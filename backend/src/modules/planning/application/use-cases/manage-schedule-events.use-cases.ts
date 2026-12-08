import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { requireCongregationScope } from '../../../../common/accounting/congregation-scope.js';
import { buildAuditChanges } from '../../../../common/audit/audit-changes.js';
import {
  AUDIT_RECORDER,
  type AuditRecorder,
} from '../../../../common/audit/audit-recorder.port.js';
import {
  ConflictDomainException,
  InvalidInputException,
  NotFoundDomainException,
} from '../../../../common/errors/domain.exception.js';
import {
  TRANSACTION_RUNNER,
  type TransactionRunner,
} from '../../../../common/persistence/transaction.js';
import type { TenantContext } from '../../../../common/tenancy/tenant-context.js';
import {
  collapseSpaces,
  comparableText,
} from '../../../../common/text/comparable-text.js';
import { ConflictEvaluator } from '../../domain/conflict-rules/conflict-evaluator.js';
import type {
  RecurrencePattern,
  ScheduleEventCategoryValue,
  ScheduleEventData,
  ScheduleEventScopeValue,
  ScheduleEventStatusValue,
} from '../../domain/planning.models.js';
import { assertScheduleNotClosed } from '../../domain/schedule-state.policy.js';
import {
  computeDedupFingerprint,
  generateRecurrenceOccurrences,
  normalizeAndAssertTimeWindow,
} from '../../domain/time-window.js';
import {
  BUDGET_LOOKUP,
  GOVERNANCE_LOOKUP,
  type BudgetLookupPort,
  type GovernanceLookupPort,
} from '../ports/lookups.port.js';
import {
  PLANNING_READER,
  PLANNING_WRITER,
  type PlanningReader,
  type PlanningWriter,
} from '../ports/planning.repository.port.js';
import { ManageSpacesUseCases } from './manage-spaces.use-cases.js';
import {
  activeSnapshots,
  aggregateConflictReports,
  assertDateWithinScheduleYear,
  assertNoBlockingOrUnconfirmedWarnings,
  assertPlanningYear,
  buildCandidate,
  isPrismaUniqueViolation,
  resolveEventReferences,
  toExistingSnapshot,
} from './planning-helpers.js';

export interface SaveScheduleEventCommand {
  readonly year: number;
  readonly directiveId: number;
  readonly title: string;
  readonly description?: string | null;
  readonly category?: ScheduleEventCategoryValue;
  readonly scope?: ScheduleEventScopeValue;
  readonly startsOn: string;
  readonly endsOn: string;
  readonly isAllDay: boolean;
  readonly startMinute?: number | null;
  readonly endMinute?: number | null;
  readonly spaceId?: number | null;
  readonly externalLocation?: string | null;
  readonly responsibleMemberId?: number | null;
  readonly budgetLineId?: number | null;
  readonly status?: Exclude<ScheduleEventStatusValue, 'CANCELLED'>;
  readonly recurrence?: RecurrencePattern;
  readonly recurrenceCount?: number;
  readonly acknowledgeWarnings?: boolean;
  readonly conflictNote?: string | null;
}

export interface MoveScheduleEventCommand {
  readonly startsOn: string;
  readonly endsOn: string;
  readonly isAllDay: boolean;
  readonly startMinute?: number | null;
  readonly endMinute?: number | null;
  readonly spaceId?: number | null;
  readonly reason: string;
  readonly acknowledgeWarnings?: boolean;
  readonly conflictNote?: string | null;
}

@Injectable()
export class ManageScheduleEventsUseCases {
  constructor(
    @Inject(PLANNING_READER) private readonly reader: PlanningReader,
    @Inject(PLANNING_WRITER) private readonly writer: PlanningWriter,
    @Inject(GOVERNANCE_LOOKUP)
    private readonly governance: GovernanceLookupPort,
    @Inject(BUDGET_LOOKUP) private readonly budgets: BudgetLookupPort,
    @Inject(TRANSACTION_RUNNER)
    private readonly transactions: TransactionRunner,
    @Inject(AUDIT_RECORDER) private readonly audit: AuditRecorder,
    private readonly evaluator: ConflictEvaluator,
    private readonly spaces: ManageSpacesUseCases,
  ) {}

  async create(
    tenant: TenantContext,
    command: SaveScheduleEventCommand,
    ipAddress: string | null,
  ): Promise<ScheduleEventData[]> {
    const scope = requireCongregationScope(
      tenant,
      'programar actividades en el cronograma',
    );
    assertPlanningYear(command.year);
    const title = collapseSpaces(command.title);
    if (!title) {
      throw new InvalidInputException('El título del evento es obligatorio.');
    }
    const normalizedTitle = comparableText(title);
    const window = normalizeAndAssertTimeWindow({
      startsOn: command.startsOn,
      endsOn: command.endsOn,
      isAllDay: command.isAllDay,
      startMinute: command.startMinute ?? null,
      endMinute: command.endMinute ?? null,
    });
    assertDateWithinScheduleYear(window.startsOn, command.year, 'el evento');

    const occurrences = generateRecurrenceOccurrences(
      window.startsOn,
      window.endsOn,
      command.recurrence ?? 'NONE',
      command.recurrenceCount ?? 1,
      command.year,
    );

    try {
      return await this.transactions.run(async (tx) => {
        const schedule = await this.writer.ensureScheduleForYear(
          scope,
          command.year,
          tx,
        );
        if (schedule.id === null) {
          throw new Error('AnnualSchedule id expected');
        }
        const locked =
          (await this.writer.lockScheduleForUpdate(scope, schedule.id, tx)) ??
          schedule;
        assertScheduleNotClosed(locked.status);

        await this.spaces.ensureDefaultSpaceIfEmpty(
          scope,
          tenant.userId,
          ipAddress,
          tx,
        );

        const refs = await resolveEventReferences(
          scope,
          {
            directiveId: command.directiveId,
            spaceId: command.spaceId ?? null,
            responsibleMemberId: command.responsibleMemberId ?? null,
            budgetLineId: command.budgetLineId ?? null,
          },
          { reader: this.reader, governance: this.governance, budgets: this.budgets },
          tx,
        );

        const existingEvents = await this.reader.listEvents(
          scope,
          { year: command.year },
          tx,
        );
        const snapshots = activeSnapshots(existingEvents);
        const reports = occurrences.map((occ) =>
          this.evaluator.evaluate(
            buildCandidate({
              directiveId: refs.directiveId,
              normalizedTitle,
              scope: command.scope ?? 'CONGREGATION_WIDE',
              startsOn: occ.startsOn,
              endsOn: occ.endsOn,
              isAllDay: window.isAllDay,
              startMinute: window.startMinute,
              endMinute: window.endMinute,
              space: refs.space,
              responsibleMemberId: refs.responsibleMemberId,
            }),
            snapshots,
          ),
        );
        const combinedReport = aggregateConflictReports(reports);
        assertNoBlockingOrUnconfirmedWarnings(
          combinedReport,
          command.acknowledgeWarnings ?? false,
        );

        const seriesGroupId = occurrences.length > 1 ? randomUUID() : null;
        const createdList: ScheduleEventData[] = [];
        const cleanNote = command.conflictNote
          ? collapseSpaces(command.conflictNote)
          : null;

        for (let i = 0; i < occurrences.length; i++) {
          const occ = occurrences[i];
          const occHasWarnings = reports[i].hasWarnings;
          const dedupFingerprint = computeDedupFingerprint({
            directiveId: refs.directiveId,
            normalizedTitle,
            startsOn: occ.startsOn,
            endsOn: occ.endsOn,
            isAllDay: window.isAllDay,
            startMinute: window.startMinute,
            endMinute: window.endMinute,
          });
          const created = await this.writer.createScheduleEvent(
            scope,
            {
              annualScheduleId: schedule.id,
              directiveId: refs.directiveId,
              workPlanItemId: null,
              seriesGroupId,
              title,
              normalizedTitle,
              description: command.description
                ? collapseSpaces(command.description)
                : null,
              category: command.category ?? 'OTHER',
              scope: command.scope ?? 'CONGREGATION_WIDE',
              startsOn: occ.startsOn,
              endsOn: occ.endsOn,
              isAllDay: window.isAllDay,
              startMinute: window.startMinute,
              endMinute: window.endMinute,
              spaceId: refs.space?.id ?? null,
              externalLocation: command.externalLocation
                ? collapseSpaces(command.externalLocation)
                : null,
              responsibleMemberId: refs.responsibleMemberId,
              budgetLineId: refs.budgetLineId,
              status: command.status ?? 'CONFIRMED',
              hasWarnings: occHasWarnings,
              warningsAcknowledged: occHasWarnings,
              conflictNote: occHasWarnings ? cleanNote : null,
              dedupFingerprint,
              createdById: tenant.userId,
            },
            tx,
          );
          createdList.push(created);
          snapshots.push(toExistingSnapshot(created));
        }

        await this.audit.record(
          {
            action:
              createdList.length > 1
                ? 'SCHEDULE_EVENT_SERIES_CREATED'
                : 'SCHEDULE_EVENT_CREATED',
            entity: 'ScheduleEvent',
            entityId: createdList[0].id,
            actor: tenant,
            changes: buildAuditChanges(
              null,
              {
                year: command.year,
                directiveId: refs.directiveId,
                eventId: createdList[0].id,
                startsOn: createdList[0].startsOn,
                endsOn: createdList[0].endsOn,
                spaceId: refs.space?.id ?? null,
                status: createdList[0].status,
                hasWarnings: combinedReport.hasWarnings,
                warningsAcknowledged: combinedReport.hasWarnings,
              },
              [
                'year',
                'directiveId',
                'eventId',
                'startsOn',
                'endsOn',
                'spaceId',
                'status',
                'hasWarnings',
                'warningsAcknowledged',
              ],
            ),
            ipAddress,
          },
          tx,
        );

        return createdList;
      });
    } catch (error) {
      if (isPrismaUniqueViolation(error)) {
        throw new ConflictDomainException(
          'Ya existe una actividad idéntica para esta directiva en esa fecha y horario.',
          'DUPLICATE_EVENT',
        );
      }
      throw error;
    }
  }

  async update(
    tenant: TenantContext,
    eventId: number,
    command: SaveScheduleEventCommand,
    ipAddress: string | null,
  ): Promise<ScheduleEventData> {
    const scope = requireCongregationScope(
      tenant,
      'editar eventos del cronograma anual',
    );
    const title = collapseSpaces(command.title);
    if (!title) {
      throw new InvalidInputException('El título del evento es obligatorio.');
    }
    const normalizedTitle = comparableText(title);
    const window = normalizeAndAssertTimeWindow({
      startsOn: command.startsOn,
      endsOn: command.endsOn,
      isAllDay: command.isAllDay,
      startMinute: command.startMinute ?? null,
      endMinute: command.endMinute ?? null,
    });

    try {
      return await this.transactions.run(async (tx) => {
        const current = await this.reader.findEventById(scope, eventId, tx);
        if (!current) {
          throw new NotFoundDomainException('El evento no existe en esta sede.');
        }
        if (current.status === 'CANCELLED') {
          throw new ConflictDomainException(
            'Un evento cancelado no puede editarse.',
            'EVENT_CANCELLED',
          );
        }
        const locked = await this.writer.lockScheduleForUpdate(
          scope,
          current.annualScheduleId,
          tx,
        );
        if (!locked) {
          throw new NotFoundDomainException('El cronograma anual no existe.');
        }
        assertScheduleNotClosed(locked.status);
        assertDateWithinScheduleYear(window.startsOn, locked.year, 'el evento');

        const refs = await resolveEventReferences(
          scope,
          {
            directiveId: command.directiveId,
            spaceId: command.spaceId ?? null,
            responsibleMemberId: command.responsibleMemberId ?? null,
            budgetLineId: command.budgetLineId ?? null,
          },
          { reader: this.reader, governance: this.governance, budgets: this.budgets },
          tx,
        );

        const yearEvents = await this.reader.listEvents(
          scope,
          { year: locked.year },
          tx,
        );
        const eventScope = command.scope ?? current.scope;
        const report = this.evaluator.evaluate(
          buildCandidate({
            excludeEventId: current.id,
            directiveId: refs.directiveId,
            normalizedTitle,
            scope: eventScope,
            startsOn: window.startsOn,
            endsOn: window.endsOn,
            isAllDay: window.isAllDay,
            startMinute: window.startMinute,
            endMinute: window.endMinute,
            space: refs.space,
            responsibleMemberId: refs.responsibleMemberId,
          }),
          activeSnapshots(yearEvents),
        );
        assertNoBlockingOrUnconfirmedWarnings(
          report,
          command.acknowledgeWarnings ?? false,
        );

        const dateOrSpaceChanged =
          current.startsOn !== window.startsOn ||
          current.endsOn !== window.endsOn ||
          current.startMinute !== window.startMinute ||
          current.endMinute !== window.endMinute ||
          current.spaceId !== (refs.space?.id ?? null);

        if (dateOrSpaceChanged) {
          const revisions = await this.reader.listEventRevisions(
            scope,
            current.id,
            tx,
          );
          await this.writer.createEventRevision(
            scope,
            {
              scheduleEventId: current.id,
              revisionNumber: revisions.length + 1,
              previousStartsOn: current.startsOn,
              previousEndsOn: current.endsOn,
              previousStartMinute: current.startMinute,
              previousEndMinute: current.endMinute,
              previousSpaceId: current.spaceId,
              newStartsOn: window.startsOn,
              newEndsOn: window.endsOn,
              newStartMinute: window.startMinute,
              newEndMinute: window.endMinute,
              newSpaceId: refs.space?.id ?? null,
              reason: 'Actualización de evento desde cronograma',
              changedById: tenant.userId,
            },
            tx,
          );
        }

        const dedupFingerprint = computeDedupFingerprint({
          directiveId: refs.directiveId,
          normalizedTitle,
          startsOn: window.startsOn,
          endsOn: window.endsOn,
          isAllDay: window.isAllDay,
          startMinute: window.startMinute,
          endMinute: window.endMinute,
        });

        const nextStatus =
          command.status ??
          (dateOrSpaceChanged && current.status === 'CONFIRMED'
            ? 'RESCHEDULED'
            : current.status);

        const updated = await this.writer.updateScheduleEvent(
          scope,
          current.id,
          {
            directiveId: refs.directiveId,
            title,
            normalizedTitle,
            description:
              command.description !== undefined
                ? command.description
                  ? collapseSpaces(command.description)
                  : null
                : current.description,
            category: command.category ?? current.category,
            scope: eventScope,
            startsOn: window.startsOn,
            endsOn: window.endsOn,
            isAllDay: window.isAllDay,
            startMinute: window.startMinute,
            endMinute: window.endMinute,
            spaceId: refs.space?.id ?? null,
            externalLocation:
              command.externalLocation !== undefined
                ? command.externalLocation
                  ? collapseSpaces(command.externalLocation)
                  : null
                : current.externalLocation,
            responsibleMemberId: refs.responsibleMemberId,
            budgetLineId: refs.budgetLineId,
            status: nextStatus,
            hasWarnings: report.hasWarnings,
            warningsAcknowledged: report.hasWarnings,
            conflictNote: report.hasWarnings
              ? (command.conflictNote
                  ? collapseSpaces(command.conflictNote)
                  : current.conflictNote)
              : null,
            dedupFingerprint,
          },
          tx,
        );
        if (!updated) {
          throw new NotFoundDomainException('No se pudo actualizar el evento.');
        }

        await this.audit.record(
          {
            action: 'SCHEDULE_EVENT_UPDATED',
            entity: 'ScheduleEvent',
            entityId: updated.id,
            actor: tenant,
            changes: buildAuditChanges(
              {
                directiveId: current.directiveId,
                startsOn: current.startsOn,
                endsOn: current.endsOn,
                spaceId: current.spaceId,
                status: current.status,
              },
              {
                directiveId: updated.directiveId,
                startsOn: updated.startsOn,
                endsOn: updated.endsOn,
                spaceId: updated.spaceId,
                status: updated.status,
              },
              ['directiveId', 'startsOn', 'endsOn', 'spaceId', 'status'],
            ),
            ipAddress,
          },
          tx,
        );

        return updated;
      });
    } catch (error) {
      if (isPrismaUniqueViolation(error)) {
        throw new ConflictDomainException(
          'Ya existe una actividad idéntica para esta directiva en esa fecha y horario.',
          'DUPLICATE_EVENT',
        );
      }
      throw error;
    }
  }

  async move(
    tenant: TenantContext,
    eventId: number,
    command: MoveScheduleEventCommand,
    ipAddress: string | null,
  ): Promise<ScheduleEventData> {
    const scope = requireCongregationScope(
      tenant,
      'reprogramar actividades del cronograma',
    );
    const reason = collapseSpaces(command.reason);
    if (!reason) {
      throw new InvalidInputException(
        'Indica un motivo breve para reprogramar la actividad.',
      );
    }
    const window = normalizeAndAssertTimeWindow({
      startsOn: command.startsOn,
      endsOn: command.endsOn,
      isAllDay: command.isAllDay,
      startMinute: command.startMinute ?? null,
      endMinute: command.endMinute ?? null,
    });

    try {
      return await this.transactions.run(async (tx) => {
        const current = await this.reader.findEventById(scope, eventId, tx);
        if (!current) {
          throw new NotFoundDomainException('El evento no existe en esta sede.');
        }
        if (current.status === 'CANCELLED') {
          throw new ConflictDomainException(
            'Un evento cancelado no se puede reprogramar.',
            'EVENT_CANCELLED',
          );
        }
        const locked = await this.writer.lockScheduleForUpdate(
          scope,
          current.annualScheduleId,
          tx,
        );
        if (!locked) {
          throw new NotFoundDomainException('El cronograma anual no existe.');
        }
        assertScheduleNotClosed(locked.status);
        assertDateWithinScheduleYear(window.startsOn, locked.year, 'el evento');

        const nextSpaceId =
          command.spaceId !== undefined ? command.spaceId : current.spaceId;
        const space =
          nextSpaceId !== null
            ? await this.reader.findSpaceById(scope, nextSpaceId, tx)
            : null;
        if (nextSpaceId !== null && !space) {
          throw new NotFoundDomainException(
            'El espacio físico no existe en esta sede.',
          );
        }

        const yearEvents = await this.reader.listEvents(
          scope,
          { year: locked.year },
          tx,
        );
        const report = this.evaluator.evaluate(
          buildCandidate({
            excludeEventId: current.id,
            directiveId: current.directiveId,
            normalizedTitle: current.normalizedTitle,
            scope: current.scope,
            startsOn: window.startsOn,
            endsOn: window.endsOn,
            isAllDay: window.isAllDay,
            startMinute: window.startMinute,
            endMinute: window.endMinute,
            space,
            responsibleMemberId: current.responsibleMemberId,
          }),
          activeSnapshots(yearEvents),
        );
        assertNoBlockingOrUnconfirmedWarnings(
          report,
          command.acknowledgeWarnings ?? false,
        );

        const revisions = await this.reader.listEventRevisions(
          scope,
          current.id,
          tx,
        );
        await this.writer.createEventRevision(
          scope,
          {
            scheduleEventId: current.id,
            revisionNumber: revisions.length + 1,
            previousStartsOn: current.startsOn,
            previousEndsOn: current.endsOn,
            previousStartMinute: current.startMinute,
            previousEndMinute: current.endMinute,
            previousSpaceId: current.spaceId,
            newStartsOn: window.startsOn,
            newEndsOn: window.endsOn,
            newStartMinute: window.startMinute,
            newEndMinute: window.endMinute,
            newSpaceId: nextSpaceId,
            reason,
            changedById: tenant.userId,
          },
          tx,
        );

        const nextStatus: ScheduleEventStatusValue =
          current.status === 'CONFIRMED' ? 'RESCHEDULED' : current.status;
        const dedupFingerprint = computeDedupFingerprint({
          directiveId: current.directiveId,
          normalizedTitle: current.normalizedTitle,
          startsOn: window.startsOn,
          endsOn: window.endsOn,
          isAllDay: window.isAllDay,
          startMinute: window.startMinute,
          endMinute: window.endMinute,
        });

        const updated = await this.writer.updateScheduleEvent(
          scope,
          current.id,
          {
            startsOn: window.startsOn,
            endsOn: window.endsOn,
            isAllDay: window.isAllDay,
            startMinute: window.startMinute,
            endMinute: window.endMinute,
            spaceId: nextSpaceId,
            status: nextStatus,
            hasWarnings: report.hasWarnings,
            warningsAcknowledged: report.hasWarnings,
            conflictNote: report.hasWarnings
              ? (command.conflictNote
                  ? collapseSpaces(command.conflictNote)
                  : current.conflictNote)
              : null,
            dedupFingerprint,
          },
          tx,
        );
        if (!updated) {
          throw new NotFoundDomainException('No se pudo reprogramar el evento.');
        }

        await this.audit.record(
          {
            action: 'SCHEDULE_EVENT_RESCHEDULED',
            entity: 'ScheduleEvent',
            entityId: updated.id,
            actor: tenant,
            changes: buildAuditChanges(
              {
                startsOn: current.startsOn,
                endsOn: current.endsOn,
                spaceId: current.spaceId,
                status: current.status,
              },
              {
                startsOn: updated.startsOn,
                endsOn: updated.endsOn,
                spaceId: updated.spaceId,
                status: updated.status,
              },
              ['startsOn', 'endsOn', 'spaceId', 'status'],
            ),
            ipAddress,
          },
          tx,
        );

        return updated;
      });
    } catch (error) {
      if (isPrismaUniqueViolation(error)) {
        throw new ConflictDomainException(
          'Ya existe una actividad idéntica para esta directiva en esa fecha y horario.',
          'DUPLICATE_EVENT',
        );
      }
      throw error;
    }
  }

  async cancel(
    tenant: TenantContext,
    eventId: number,
    rawReason: string,
    ipAddress: string | null,
  ): Promise<ScheduleEventData> {
    const scope = requireCongregationScope(
      tenant,
      'cancelar actividades del cronograma',
    );
    const reason = collapseSpaces(rawReason);
    if (!reason) {
      throw new InvalidInputException(
        'Indica un motivo para cancelar la actividad.',
      );
    }

    return this.transactions.run(async (tx) => {
      const current = await this.reader.findEventById(scope, eventId, tx);
      if (!current) {
        throw new NotFoundDomainException('El evento no existe en esta sede.');
      }
      if (current.status === 'CANCELLED') {
        return current;
      }
      const locked = await this.writer.lockScheduleForUpdate(
        scope,
        current.annualScheduleId,
        tx,
      );
      if (!locked) {
        throw new NotFoundDomainException('El cronograma anual no existe.');
      }
      assertScheduleNotClosed(locked.status);

      const revisions = await this.reader.listEventRevisions(
        scope,
        current.id,
        tx,
      );
      await this.writer.createEventRevision(
        scope,
        {
          scheduleEventId: current.id,
          revisionNumber: revisions.length + 1,
          previousStartsOn: current.startsOn,
          previousEndsOn: current.endsOn,
          previousStartMinute: current.startMinute,
          previousEndMinute: current.endMinute,
          previousSpaceId: current.spaceId,
          newStartsOn: current.startsOn,
          newEndsOn: current.endsOn,
          newStartMinute: current.startMinute,
          newEndMinute: current.endMinute,
          newSpaceId: current.spaceId,
          reason: `Cancelado: ${reason}`.slice(0, 255),
          changedById: tenant.userId,
        },
        tx,
      );

      const updated = await this.writer.updateScheduleEvent(
        scope,
        current.id,
        {
          status: 'CANCELLED',
          activeKey: null,
        },
        tx,
      );
      if (!updated) {
        throw new NotFoundDomainException('No se pudo cancelar el evento.');
      }

      if (current.workPlanItemId !== null) {
        await this.writer.updateWorkPlanItemDecision(
          scope,
          current.workPlanItemId,
          {
            status: 'CANCELLED',
            decisionComment: reason,
            decidedById: tenant.userId,
            decidedAt: new Date(),
          },
          tx,
        );
      }

      await this.audit.record(
        {
          action: 'SCHEDULE_EVENT_CANCELLED',
          entity: 'ScheduleEvent',
          entityId: updated.id,
          actor: tenant,
          changes: buildAuditChanges(
            { status: current.status },
            { status: 'CANCELLED' },
            ['status'],
          ),
          ipAddress,
        },
        tx,
      );
      return updated;
    });
  }
}
