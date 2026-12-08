import { Inject, Injectable } from '@nestjs/common';
import { requireCongregationScope } from '../../../../common/accounting/congregation-scope.js';
import { buildAuditChanges } from '../../../../common/audit/audit-changes.js';
import {
  AUDIT_RECORDER,
  type AuditRecorder,
} from '../../../../common/audit/audit-recorder.port.js';
import {
  BusinessRuleException,
  ForbiddenDomainException,
} from '../../../../common/errors/domain.exception.js';
import {
  TRANSACTION_RUNNER,
  type TransactionRunner,
} from '../../../../common/persistence/transaction.js';
import type { TenantContext } from '../../../../common/tenancy/tenant-context.js';
import { Clock } from '../../../../common/time/bogota-time.js';
import { ConflictEvaluator } from '../../domain/conflict-rules/conflict-evaluator.js';
import type {
  AnnualScheduleData,
  AnnualScheduleStatusValue,
  CopyScheduleResult,
} from '../../domain/planning.models.js';
import {
  assertAnnualScheduleTransition,
  assertScheduleNotClosed,
} from '../../domain/schedule-state.policy.js';
import {
  computeDedupFingerprint,
  shiftIsoDateToYear,
} from '../../domain/time-window.js';
import {
  PLANNING_READER,
  PLANNING_WRITER,
  type PlanningReader,
  type PlanningWriter,
} from '../ports/planning.repository.port.js';
import {
  activeSnapshots,
  assertPlanningYear,
  buildCandidate,
} from './planning-helpers.js';

const APPROVAL_REQUIRED_STATUSES: ReadonlySet<AnnualScheduleStatusValue> =
  new Set(['APPROVED', 'CLOSED']);

@Injectable()
export class ManageAnnualScheduleStatusUseCase {
  constructor(
    @Inject(PLANNING_READER) private readonly reader: PlanningReader,
    @Inject(PLANNING_WRITER) private readonly writer: PlanningWriter,
    @Inject(TRANSACTION_RUNNER)
    private readonly transactions: TransactionRunner,
    @Inject(AUDIT_RECORDER) private readonly audit: AuditRecorder,
    private readonly evaluator: ConflictEvaluator,
    private readonly clock: Clock,
  ) {}

  async changeStatus(
    tenant: TenantContext,
    year: number,
    input: {
      readonly status: AnnualScheduleStatusValue;
      readonly approvalActaRef?: string | null;
      readonly notes?: string | null;
    },
    ipAddress: string | null,
  ): Promise<AnnualScheduleData> {
    const scope = requireCongregationScope(
      tenant,
      'cambiar el estado del cronograma anual',
    );
    assertPlanningYear(year);

    if (
      APPROVAL_REQUIRED_STATUSES.has(input.status) &&
      !tenant.has('planning.approve')
    ) {
      throw new ForbiddenDomainException(
        'Solo la Junta Local o Pastor (permiso planning.approve) puede aprobar o cerrar el cronograma anual.',
      );
    }

    return this.transactions.run(async (tx) => {
      const schedule = await this.writer.ensureScheduleForYear(scope, year, tx);
      if (schedule.id === null) {
        throw new Error('AnnualSchedule id expected after ensureScheduleForYear');
      }
      const locked =
        (await this.writer.lockScheduleForUpdate(scope, schedule.id, tx)) ??
        schedule;
      assertAnnualScheduleTransition(locked.status, input.status);

      const now = this.clock.now();
      const updated = await this.writer.updateScheduleStatus(
        scope,
        schedule.id,
        {
          status: input.status,
          ...(input.approvalActaRef !== undefined
            ? { approvalActaRef: input.approvalActaRef }
            : {}),
          ...(input.notes !== undefined ? { notes: input.notes } : {}),
          ...(input.status === 'APPROVED'
            ? { approvedAt: now, approvedById: tenant.userId }
            : {}),
          ...(input.status === 'PUBLISHED' ? { publishedAt: now } : {}),
          ...(input.status === 'CLOSED' ? { closedAt: now } : {}),
        },
        tx,
      );
      if (!updated) {
        throw new Error('Failed to update AnnualSchedule');
      }

      await this.audit.record(
        {
          action: 'ANNUAL_SCHEDULE_STATUS_CHANGED',
          entity: 'AnnualSchedule',
          entityId: schedule.id,
          actor: tenant,
          changes: buildAuditChanges(
            { year: locked.year, status: locked.status },
            { year: updated.year, status: updated.status },
            ['year', 'status'],
          ),
          ipAddress,
        },
        tx,
      );

      return updated;
    });
  }

  async copyFromYear(
    tenant: TenantContext,
    sourceYear: number,
    targetYear: number,
    ipAddress: string | null,
  ): Promise<CopyScheduleResult> {
    const scope = requireCongregationScope(
      tenant,
      'copiar un cronograma anual a otro año',
    );
    assertPlanningYear(sourceYear);
    assertPlanningYear(targetYear);
    if (sourceYear === targetYear) {
      throw new BusinessRuleException(
        'El año origen y el año destino deben ser distintos.',
        'SAME_SOURCE_AND_TARGET_YEAR',
      );
    }

    return this.transactions.run(async (tx) => {
      const [targetSchedule, sourceEvents] = await Promise.all([
        this.writer.ensureScheduleForYear(scope, targetYear, tx),
        this.reader.listEvents(scope, { year: sourceYear }, tx),
      ]);
      if (targetSchedule.id === null) {
        throw new Error('AnnualSchedule id expected after ensureScheduleForYear');
      }
      const locked =
        (await this.writer.lockScheduleForUpdate(scope, targetSchedule.id, tx)) ??
        targetSchedule;
      assertScheduleNotClosed(locked.status);

      const existingTargetEvents = await this.reader.listEvents(
        scope,
        { year: targetYear },
        tx,
      );
      const snapshots = activeSnapshots(existingTargetEvents);
      const seenFingerprints = new Set<string>(
        existingTargetEvents
          .filter((e) => e.status !== 'CANCELLED')
          .map((e) =>
            computeDedupFingerprint({
              directiveId: e.directiveId,
              normalizedTitle: e.normalizedTitle,
              startsOn: e.startsOn,
              endsOn: e.endsOn,
              isAllDay: e.isAllDay,
              startMinute: e.startMinute,
              endMinute: e.endMinute,
            }),
          ),
      );

      let createdCount = 0;
      let skippedCount = 0;

      for (const source of sourceEvents) {
        if (source.status === 'CANCELLED') {
          continue;
        }
        const startsOn = shiftIsoDateToYear(source.startsOn, targetYear);
        const endsOn = shiftIsoDateToYear(source.endsOn, targetYear);
        const dedupFingerprint = computeDedupFingerprint({
          directiveId: source.directiveId,
          normalizedTitle: source.normalizedTitle,
          startsOn,
          endsOn,
          isAllDay: source.isAllDay,
          startMinute: source.startMinute,
          endMinute: source.endMinute,
        });

        if (seenFingerprints.has(dedupFingerprint)) {
          skippedCount++;
          continue;
        }

        const candidate = buildCandidate({
          directiveId: source.directiveId,
          normalizedTitle: source.normalizedTitle,
          scope: source.scope,
          startsOn,
          endsOn,
          isAllDay: source.isAllDay,
          startMinute: source.startMinute,
          endMinute: source.endMinute,
          space:
            source.spaceId !== null
              ? {
                  id: source.spaceId,
                  name: source.spaceName ?? 'Espacio',
                  capacity: null,
                  colorToken: source.spaceColorToken ?? 'slate',
                  isExclusive: source.spaceIsExclusive,
                  isActive: true,
                }
              : null,
          responsibleMemberId: source.responsibleMemberId,
        });
        const report = this.evaluator.evaluate(candidate, snapshots);
        if (report.hasBlocking) {
          skippedCount++;
          continue;
        }

        const created = await this.writer.createScheduleEvent(
          scope,
          {
            annualScheduleId: targetSchedule.id,
            directiveId: source.directiveId,
            workPlanItemId: null,
            seriesGroupId: null,
            title: source.title,
            normalizedTitle: source.normalizedTitle,
            description: source.description,
            category: source.category,
            scope: source.scope,
            startsOn,
            endsOn,
            isAllDay: source.isAllDay,
            startMinute: source.startMinute,
            endMinute: source.endMinute,
            spaceId: source.spaceId,
            externalLocation: source.externalLocation,
            responsibleMemberId: source.responsibleMemberId,
            budgetLineId: null,
            status: 'TENTATIVE',
            hasWarnings: report.hasWarnings,
            warningsAcknowledged: report.hasWarnings,
            conflictNote: report.hasWarnings
              ? `Copiado desde ${sourceYear} con simultaneidad`
              : null,
            dedupFingerprint,
            createdById: tenant.userId,
          },
          tx,
        );
        seenFingerprints.add(dedupFingerprint);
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
        createdCount++;
      }

      await this.audit.record(
        {
          action: 'ANNUAL_SCHEDULE_COPIED',
          entity: 'AnnualSchedule',
          entityId: targetSchedule.id,
          actor: tenant,
          changes: buildAuditChanges(
            null,
            {
              year: targetYear,
              sourceYear,
              createdCount,
              skippedCount,
            },
            ['year', 'sourceYear', 'createdCount', 'skippedCount'],
          ),
          ipAddress,
        },
        tx,
      );

      return { sourceYear, targetYear, createdCount, skippedCount };
    });
  }
}
