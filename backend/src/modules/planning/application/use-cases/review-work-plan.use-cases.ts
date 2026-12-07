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
import { Clock } from '../../../../common/time/bogota-time.js';
import { ConflictEvaluator } from '../../domain/conflict-rules/conflict-evaluator.js';
import type {
  RecordDecisionsResult,
  ReviewQueuePlan,
  ScheduleEventData,
  WorkPlanItemStatusValue,
  WorkPlanStatusValue,
} from '../../domain/planning.models.js';
import {
  assertScheduleNotClosed,
  assertWorkPlanReviewable,
} from '../../domain/schedule-state.policy.js';
import {
  computeDedupFingerprint,
  normalizeAndAssertTimeWindow,
} from '../../domain/time-window.js';
import {
  PLANNING_READER,
  PLANNING_WRITER,
  type PlanningReader,
  type PlanningWriter,
} from '../ports/planning.repository.port.js';
import {
  activeSnapshots,
  assertNoBlockingOrUnconfirmedWarnings,
  assertPlanningYear,
  buildCandidate,
  isPrismaUniqueViolation,
} from './planning-helpers.js';

export type BoardItemDecisionChoice =
  | 'APPROVED'
  | 'ADJUSTMENT_REQUESTED'
  | 'REJECTED';

export interface ItemDecisionInput {
  readonly workPlanItemId: number;
  readonly decision: BoardItemDecisionChoice;
  readonly comment?: string | null;
}

export interface RecordDecisionsCommand {
  readonly actaReference?: string | null;
  readonly reviewSummary?: string | null;
  readonly scheduleImmediately?: boolean;
  readonly acknowledgeWarnings?: boolean;
  readonly conflictNote?: string | null;
  readonly decisions: readonly ItemDecisionInput[];
}

export interface ScheduleApprovedItemCommand {
  readonly startsOn?: string;
  readonly endsOn?: string;
  readonly isAllDay?: boolean;
  readonly startMinute?: number | null;
  readonly endMinute?: number | null;
  readonly spaceId?: number | null;
  readonly externalLocation?: string | null;
  readonly responsibleMemberId?: number | null;
  readonly budgetLineId?: number | null;
  readonly acknowledgeWarnings?: boolean;
  readonly conflictNote?: string | null;
}

@Injectable()
export class ReviewWorkPlanUseCases {
  constructor(
    @Inject(PLANNING_READER) private readonly reader: PlanningReader,
    @Inject(PLANNING_WRITER) private readonly writer: PlanningWriter,
    @Inject(TRANSACTION_RUNNER)
    private readonly transactions: TransactionRunner,
    @Inject(AUDIT_RECORDER) private readonly audit: AuditRecorder,
    private readonly evaluator: ConflictEvaluator,
    private readonly clock: Clock,
  ) {}

  async getReviewQueue(
    tenant: TenantContext,
    requestedYear: number | null,
  ): Promise<ReviewQueuePlan[]> {
    const scope = requireCongregationScope(
      tenant,
      'consultar la bandeja de revisión de Junta Local',
    );
    const year = requestedYear ?? Number(this.clock.today().slice(0, 4));
    assertPlanningYear(year);

    const [plans, spaces, yearEvents] = await Promise.all([
      this.reader.listReviewQueuePlans(scope, year),
      this.reader.listSpaces(scope),
      this.reader.listEvents(scope, { year }),
    ]);

    const spaceById = new Map(spaces.map((s) => [s.id, s]));
    const snapshots = activeSnapshots(yearEvents);

    return plans.map((detail) => {
      let warningItemsCount = 0;
      const items = detail.items.map((item) => {
        if (
          item.status === 'REJECTED' ||
          item.status === 'CANCELLED' ||
          item.status === 'SCHEDULED'
        ) {
          return { item, findings: [] };
        }
        const report = this.evaluator.evaluate(
          buildCandidate({
            directiveId: detail.directiveId,
            normalizedTitle: comparableText(item.title),
            scope: item.scope,
            startsOn: item.proposedStartsOn,
            endsOn: item.proposedEndsOn,
            isAllDay: item.isAllDay,
            startMinute: item.startMinute,
            endMinute: item.endMinute,
            space:
              item.preferredSpaceId !== null
                ? (spaceById.get(item.preferredSpaceId) ?? null)
                : null,
            responsibleMemberId: null,
          }),
          snapshots,
        );
        if (report.findings.length > 0) {
          warningItemsCount++;
        }
        return { item, findings: report.findings };
      });

      const { items: _omitItems, decisions: _omitDecisions, ...planSummary } = detail;
      void _omitItems;
      void _omitDecisions;
      return {
        plan: planSummary,
        warningItemsCount,
        items,
      };
    });
  }

  async recordDecisions(
    tenant: TenantContext,
    workPlanId: number,
    command: RecordDecisionsCommand,
    ipAddress: string | null,
  ): Promise<RecordDecisionsResult> {
    const scope = requireCongregationScope(
      tenant,
      'emitir decisiones de Junta Local sobre planes de trabajo',
    );
    if (command.decisions.length === 0) {
      throw new InvalidInputException(
        'Indica al menos una decisión sobre las actividades del plan.',
      );
    }

    return this.transactions.run(async (tx) => {
      const plan = await this.reader.findWorkPlanById(scope, workPlanId, tx);
      if (!plan) {
        throw new NotFoundDomainException(
          'El plan de trabajo no existe en esta sede.',
        );
      }
      const locked = await this.writer.lockScheduleForUpdate(
        scope,
        plan.annualScheduleId,
        tx,
      );
      if (!locked) {
        throw new NotFoundDomainException('El cronograma anual no existe.');
      }
      assertScheduleNotClosed(locked.status);
      assertWorkPlanReviewable(plan.status);

      const itemsById = new Map(plan.items.map((item) => [item.id, item]));
      const now = this.clock.now();
      const actaRef = command.actaReference
        ? collapseSpaces(command.actaReference)
        : null;
      const reviewSummary = command.reviewSummary
        ? collapseSpaces(command.reviewSummary)
        : null;

      const effectiveStatuses = new Map<number, WorkPlanItemStatusValue>(
        plan.items.map((i) => [i.id, i.status]),
      );
      const approvedToSchedule: number[] = [];

      for (const entry of command.decisions) {
        const item = itemsById.get(entry.workPlanItemId);
        if (!item) {
          throw new NotFoundDomainException(
            `La actividad #${entry.workPlanItemId} no pertenece a este plan.`,
          );
        }
        if (item.status === 'SCHEDULED' || item.status === 'CANCELLED') {
          throw new ConflictDomainException(
            `La actividad «${item.title}» ya está ${item.status === 'SCHEDULED' ? 'programada' : 'cancelada'} y no puede volver a decidirse desde el plan.`,
            'INVALID_PLAN_TRANSITION',
          );
        }
        const comment = entry.comment ? collapseSpaces(entry.comment) : null;
        await this.writer.updateWorkPlanItemDecision(
          scope,
          item.id,
          {
            status: entry.decision,
            decisionComment: comment,
            decidedById: tenant.userId,
            decidedAt: now,
          },
          tx,
        );
        await this.writer.createDecisionLog(
          scope,
          {
            workPlanId: plan.id,
            workPlanItemId: item.id,
            decision: entry.decision,
            actaReference: actaRef,
            comment,
            decidedById: tenant.userId,
          },
          tx,
        );
        effectiveStatuses.set(item.id, entry.decision);
        if (entry.decision === 'APPROVED') {
          approvedToSchedule.push(item.id);
        }
      }

      const createdEvents: ScheduleEventData[] = [];
      let skippedDuplicates = 0;

      if (command.scheduleImmediately && approvedToSchedule.length > 0) {
        const [spaces, yearEvents] = await Promise.all([
          this.reader.listSpaces(scope, tx),
          this.reader.listEvents(scope, { year: plan.year }, tx),
        ]);
        const spaceById = new Map(spaces.map((s) => [s.id, s]));
        const snapshots = activeSnapshots(yearEvents);

        for (const itemId of approvedToSchedule) {
          const item = itemsById.get(itemId)!;
          const normalizedTitle = comparableText(item.title);
          const space =
            item.preferredSpaceId !== null
              ? (spaceById.get(item.preferredSpaceId) ?? null)
              : null;

          const report = this.evaluator.evaluate(
            buildCandidate({
              directiveId: plan.directiveId,
              normalizedTitle,
              scope: item.scope,
              startsOn: item.proposedStartsOn,
              endsOn: item.proposedEndsOn,
              isAllDay: item.isAllDay,
              startMinute: item.startMinute,
              endMinute: item.endMinute,
              space,
              responsibleMemberId: null,
            }),
            snapshots,
          );
          if (report.hasBlocking) {
            skippedDuplicates++;
            continue;
          }
          assertNoBlockingOrUnconfirmedWarnings(
            report,
            command.acknowledgeWarnings ?? false,
          );

          const dedupFingerprint = computeDedupFingerprint({
            directiveId: plan.directiveId,
            normalizedTitle,
            startsOn: item.proposedStartsOn,
            endsOn: item.proposedEndsOn,
            isAllDay: item.isAllDay,
            startMinute: item.startMinute,
            endMinute: item.endMinute,
          });
          const created = await this.writer.createScheduleEvent(
            scope,
            {
              annualScheduleId: plan.annualScheduleId,
              directiveId: plan.directiveId,
              workPlanItemId: item.id,
              seriesGroupId: null,
              title: item.title,
              normalizedTitle,
              description: item.description,
              category: item.category,
              scope: item.scope,
              startsOn: item.proposedStartsOn,
              endsOn: item.proposedEndsOn,
              isAllDay: item.isAllDay,
              startMinute: item.startMinute,
              endMinute: item.endMinute,
              spaceId: item.preferredSpaceId,
              externalLocation: null,
              responsibleMemberId: null,
              budgetLineId: item.budgetLineId,
              status: 'CONFIRMED',
              hasWarnings: report.hasWarnings,
              warningsAcknowledged: report.hasWarnings,
              conflictNote: report.hasWarnings
                ? (command.conflictNote ? collapseSpaces(command.conflictNote) : null)
                : null,
              dedupFingerprint,
              createdById: tenant.userId,
            },
            tx,
          );
          createdEvents.push(created);
          snapshots.push({
            id: created.id,
            directiveId: created.directiveId,
            directiveName: created.directiveName,
            title: created.title,
            normalizedTitle: created.normalizedTitle,
            scope: created.scope,
            startsOn: created.startsOn,
            endsOn: created.endsOn,
            isAllDay: created.isAllDay,
            startMinute: created.startMinute,
            endMinute: created.endMinute,
            spaceId: created.spaceId,
            spaceName: created.spaceName,
            spaceIsExclusive: created.spaceIsExclusive,
            responsibleMemberId: created.responsibleMemberId,
            responsibleMemberName: created.responsibleMemberName,
          });

          await this.writer.updateWorkPlanItemDecision(
            scope,
            item.id,
            {
              status: 'SCHEDULED',
              decisionComment:
                command.decisions.find((d) => d.workPlanItemId === item.id)
                  ?.comment ?? item.decisionComment,
              decidedById: tenant.userId,
              decidedAt: now,
            },
            tx,
          );
          effectiveStatuses.set(item.id, 'SCHEDULED');
        }
      }

      const statusesList = [...effectiveStatuses.values()];
      let nextPlanStatus: WorkPlanStatusValue;
      if (statusesList.includes('ADJUSTMENT_REQUESTED')) {
        nextPlanStatus = 'CHANGES_REQUESTED';
      } else if (statusesList.includes('PROPOSED')) {
        nextPlanStatus = 'UNDER_REVIEW';
      } else {
        nextPlanStatus = 'REVIEWED';
      }

      await this.writer.updateWorkPlanStatus(
        scope,
        plan.id,
        {
          status: nextPlanStatus,
          ...(actaRef !== null ? { reviewActaRef: actaRef } : {}),
          ...(reviewSummary !== null ? { reviewSummary } : {}),
          reviewedAt: now,
        },
        tx,
      );

      await this.audit.record(
        {
          action: 'WORK_PLAN_DECISION_RECORDED',
          entity: 'DirectiveWorkPlan',
          entityId: plan.id,
          actor: tenant,
          changes: buildAuditChanges(
            { status: plan.status },
            {
              year: plan.year,
              directiveId: plan.directiveId,
              status: nextPlanStatus,
              decidedCount: command.decisions.length,
              scheduledCount: createdEvents.length,
            },
            ['year', 'directiveId', 'status', 'decidedCount', 'scheduledCount'],
          ),
          ipAddress,
        },
        tx,
      );

      const updatedPlan = await this.reader.findWorkPlanById(scope, plan.id, tx);
      if (!updatedPlan) {
        throw new NotFoundDomainException('No se pudo leer el plan actualizado.');
      }

      return {
        plan: updatedPlan,
        decidedCount: command.decisions.length,
        scheduledCount: createdEvents.length,
        skippedDuplicates,
        createdEvents,
      };
    });
  }

  async scheduleApprovedItem(
    tenant: TenantContext,
    itemId: number,
    command: ScheduleApprovedItemCommand,
    ipAddress: string | null,
  ): Promise<ScheduleEventData> {
    const scope = requireCongregationScope(
      tenant,
      'agendar en calendario una actividad aprobada',
    );

    try {
      return await this.transactions.run(async (tx) => {
        const found = await this.reader.findWorkPlanItemById(scope, itemId, tx);
        if (!found) {
          throw new NotFoundDomainException(
            'La actividad del plan no existe en esta sede.',
          );
        }
        const { item, workPlan } = found;
        const locked = await this.writer.lockScheduleForUpdate(
          scope,
          workPlan.annualScheduleId,
          tx,
        );
        if (!locked) {
          throw new NotFoundDomainException('El cronograma anual no existe.');
        }
        assertScheduleNotClosed(locked.status);

        if (item.status !== 'APPROVED') {
          throw new ConflictDomainException(
            'Solo puedes agendar actividades en estado Aprobada.',
            'INVALID_PLAN_TRANSITION',
          );
        }

        const window = normalizeAndAssertTimeWindow({
          startsOn: command.startsOn ?? item.proposedStartsOn,
          endsOn: command.endsOn ?? item.proposedEndsOn,
          isAllDay: command.isAllDay ?? item.isAllDay,
          startMinute:
            command.startMinute !== undefined
              ? command.startMinute
              : item.startMinute,
          endMinute:
            command.endMinute !== undefined ? command.endMinute : item.endMinute,
        });

        const spaceId =
          command.spaceId !== undefined ? command.spaceId : item.preferredSpaceId;
        const space =
          spaceId !== null
            ? await this.reader.findSpaceById(scope, spaceId, tx)
            : null;
        if (spaceId !== null && !space) {
          throw new NotFoundDomainException(
            'El espacio físico seleccionado no existe en esta sede.',
          );
        }

        const yearEvents = await this.reader.listEvents(
          scope,
          { year: workPlan.year },
          tx,
        );
        const normalizedTitle = comparableText(item.title);
        const report = this.evaluator.evaluate(
          buildCandidate({
            directiveId: workPlan.directiveId,
            normalizedTitle,
            scope: item.scope,
            startsOn: window.startsOn,
            endsOn: window.endsOn,
            isAllDay: window.isAllDay,
            startMinute: window.startMinute,
            endMinute: window.endMinute,
            space,
            responsibleMemberId: command.responsibleMemberId ?? null,
          }),
          activeSnapshots(yearEvents),
        );
        assertNoBlockingOrUnconfirmedWarnings(
          report,
          command.acknowledgeWarnings ?? false,
        );

        const dedupFingerprint = computeDedupFingerprint({
          directiveId: workPlan.directiveId,
          normalizedTitle,
          startsOn: window.startsOn,
          endsOn: window.endsOn,
          isAllDay: window.isAllDay,
          startMinute: window.startMinute,
          endMinute: window.endMinute,
        });

        const created = await this.writer.createScheduleEvent(
          scope,
          {
            annualScheduleId: workPlan.annualScheduleId,
            directiveId: workPlan.directiveId,
            workPlanItemId: item.id,
            seriesGroupId: null,
            title: item.title,
            normalizedTitle,
            description: item.description,
            category: item.category,
            scope: item.scope,
            startsOn: window.startsOn,
            endsOn: window.endsOn,
            isAllDay: window.isAllDay,
            startMinute: window.startMinute,
            endMinute: window.endMinute,
            spaceId: space?.id ?? null,
            externalLocation: command.externalLocation
              ? collapseSpaces(command.externalLocation)
              : null,
            responsibleMemberId: command.responsibleMemberId ?? null,
            budgetLineId:
              command.budgetLineId !== undefined
                ? command.budgetLineId
                : item.budgetLineId,
            status: 'CONFIRMED',
            hasWarnings: report.hasWarnings,
            warningsAcknowledged: report.hasWarnings,
            conflictNote: report.hasWarnings
              ? (command.conflictNote ? collapseSpaces(command.conflictNote) : null)
              : null,
            dedupFingerprint,
            createdById: tenant.userId,
          },
          tx,
        );

        const now = this.clock.now();
        await this.writer.updateWorkPlanItemDecision(
          scope,
          item.id,
          {
            status: 'SCHEDULED',
            decisionComment: item.decisionComment,
            decidedById: tenant.userId,
            decidedAt: now,
          },
          tx,
        );
        await this.writer.createDecisionLog(
          scope,
          {
            workPlanId: workPlan.id,
            workPlanItemId: item.id,
            decision: 'SCHEDULED',
            actaReference: workPlan.reviewActaRef,
            comment: `Agendado por Secretaría el ${window.startsOn}.`,
            decidedById: tenant.userId,
          },
          tx,
        );

        await this.audit.record(
          {
            action: 'SCHEDULE_EVENT_CREATED',
            entity: 'ScheduleEvent',
            entityId: created.id,
            actor: tenant,
            changes: buildAuditChanges(
              null,
              {
                year: created.year,
                directiveId: created.directiveId,
                workPlanItemId: item.id,
                eventId: created.id,
                startsOn: created.startsOn,
                hasWarnings: created.hasWarnings,
              },
              [
                'year',
                'directiveId',
                'workPlanItemId',
                'eventId',
                'startsOn',
                'hasWarnings',
              ],
            ),
            ipAddress,
          },
          tx,
        );
        return created;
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
}
