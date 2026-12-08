import { Inject, Injectable } from '@nestjs/common';
import {
  CONGREGATION_LOOKUP,
  type CongregationLookup,
} from '../../../../common/accounting/congregation-lookup.port.js';
import { requireCongregationScope } from '../../../../common/accounting/congregation-scope.js';
import { NotFoundDomainException } from '../../../../common/errors/domain.exception.js';
import type { TenantContext } from '../../../../common/tenancy/tenant-context.js';
import { Clock } from '../../../../common/time/bogota-time.js';
import { ConflictEvaluator } from '../../domain/conflict-rules/conflict-evaluator.js';
import type {
  PlanningKpis,
  PlanningOverview,
  ScheduleEventData,
  ScheduleEventDetail,
  ScheduleEventStatusValue,
} from '../../domain/planning.models.js';
import {
  BUDGET_LOOKUP,
  GOVERNANCE_LOOKUP,
  type BudgetLookupPort,
  type GovernanceLookupPort,
} from '../ports/lookups.port.js';
import {
  PLANNING_READER,
  type ListEventsFilter,
  type PlanningReader,
} from '../ports/planning.repository.port.js';
import {
  activeSnapshots,
  assertPlanningYear,
  emptyAnnualSchedule,
  toExistingSnapshot,
} from './planning-helpers.js';

@Injectable()
export class GetAnnualCalendarUseCase {
  constructor(
    @Inject(PLANNING_READER) private readonly reader: PlanningReader,
    @Inject(GOVERNANCE_LOOKUP)
    private readonly governance: GovernanceLookupPort,
    @Inject(BUDGET_LOOKUP) private readonly budgets: BudgetLookupPort,
    @Inject(CONGREGATION_LOOKUP)
    private readonly congregations: CongregationLookup,
    private readonly evaluator: ConflictEvaluator,
    private readonly clock: Clock,
  ) {}

  async getOverview(
    tenant: TenantContext,
    requestedYear: number | null,
  ): Promise<PlanningOverview> {
    const scope = requireCongregationScope(
      tenant,
      'consultar el cronograma anual',
    );
    const currentYear = Number(this.clock.today().slice(0, 4));
    const year = requestedYear ?? currentYear;
    assertPlanningYear(year);

    const [
      congregationName,
      availableYearsRaw,
      scheduleRow,
      spaces,
      directives,
      members,
      budgetLines,
      workPlans,
      proposedItems,
      events,
    ] = await Promise.all([
      this.congregations.nameOf(scope, scope.requireCongregationId()),
      this.reader.listAvailableYears(scope),
      this.reader.findScheduleByYear(scope, year),
      this.reader.listSpaces(scope),
      this.governance.listDirectives(scope),
      this.governance.listActiveMembers(scope),
      this.budgets.listCommitteeLines(scope, year),
      this.reader.listWorkPlanSummariesByYear(scope, year),
      this.reader.listPendingPlanItemsByYear(scope, year),
      this.reader.listEvents(scope, { year, includeCancelled: true }),
    ]);

    const availableYears = [
      ...new Set([currentYear + 1, currentYear, year, ...availableYearsRaw]),
    ].sort((a, b) => b - a);

    const activeEvents = events.filter((e) => e.status !== 'CANCELLED');
    const kpis: PlanningKpis = {
      totalEvents: events.length,
      activeEvents: activeEvents.length,
      confirmedEvents: activeEvents.filter(
        (e) => e.status === 'CONFIRMED' || e.status === 'RESCHEDULED' || e.status === 'COMPLETED',
      ).length,
      simultaneousWarningEvents: activeEvents.filter((e) => e.hasWarnings).length,
      workPlansTotal: workPlans.length,
      workPlansPendingReview: workPlans.filter(
        (p) => p.status === 'PENDING_REVIEW' || p.status === 'UNDER_REVIEW',
      ).length,
      approvedUnscheduledItems: workPlans.reduce(
        (sum, p) => sum + p.counts.approved,
        0,
      ),
    };

    return {
      year,
      availableYears,
      congregationName: congregationName ?? 'Congregación',
      schedule: scheduleRow ?? emptyAnnualSchedule(year),
      spaces,
      directives,
      members,
      budgetLines,
      workPlans,
      proposedItems,
      events,
      kpis,
    };
  }

  async listEvents(
    tenant: TenantContext,
    filters: ListEventsFilter,
  ): Promise<ScheduleEventData[]> {
    const scope = requireCongregationScope(
      tenant,
      'consultar los eventos del cronograma',
    );
    assertPlanningYear(filters.year);
    return this.reader.listEvents(scope, filters);
  }

  async getEventDetail(
    tenant: TenantContext,
    eventId: number,
  ): Promise<ScheduleEventDetail> {
    const scope = requireCongregationScope(
      tenant,
      'consultar el detalle del evento',
    );
    const event = await this.reader.findEventById(scope, eventId);
    if (!event) {
      throw new NotFoundDomainException('El evento no existe en esta sede.');
    }
    const [revisions, yearEvents] = await Promise.all([
      this.reader.listEventRevisions(scope, eventId),
      this.reader.listEvents(scope, { year: event.year }),
    ]);

    const currentWarnings =
      event.status === ('CANCELLED' as ScheduleEventStatusValue)
        ? []
        : this.evaluator.evaluate(
            {
              excludeEventId: event.id,
              directiveId: event.directiveId,
              normalizedTitle: event.normalizedTitle,
              scope: event.scope,
              startsOn: event.startsOn,
              endsOn: event.endsOn,
              isAllDay: event.isAllDay,
              startMinute: event.startMinute,
              endMinute: event.endMinute,
              spaceId: event.spaceId,
              spaceIsExclusive: event.spaceIsExclusive,
              responsibleMemberId: event.responsibleMemberId,
            },
            activeSnapshots(yearEvents),
          ).warnings;

    // Preserve explicit snapshots if ever needed cleanly.
    void toExistingSnapshot;

    return {
      ...event,
      revisions,
      currentWarnings,
    };
  }
}
