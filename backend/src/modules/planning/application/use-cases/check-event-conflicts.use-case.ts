import { Inject, Injectable } from '@nestjs/common';
import { requireCongregationScope } from '../../../../common/accounting/congregation-scope.js';
import type { TenantContext } from '../../../../common/tenancy/tenant-context.js';
import { comparableText } from '../../../../common/text/comparable-text.js';
import {
  ConflictEvaluator,
  type SuggestedDateSlot,
} from '../../domain/conflict-rules/conflict-evaluator.js';
import type { ConflictReport } from '../../domain/conflict-rules/conflict-rule.interface.js';
import type {
  RecurrencePattern,
  ScheduleEventScopeValue,
} from '../../domain/planning.models.js';
import {
  generateRecurrenceOccurrences,
  normalizeAndAssertTimeWindow,
} from '../../domain/time-window.js';
import {
  PLANNING_READER,
  type PlanningReader,
} from '../ports/planning.repository.port.js';
import {
  activeSnapshots,
  aggregateConflictReports,
  assertDateWithinScheduleYear,
  assertPlanningYear,
  buildCandidate,
} from './planning-helpers.js';

export interface CheckEventConflictsCommand {
  readonly year: number;
  readonly excludeEventId?: number | null;
  readonly directiveId: number;
  readonly title: string;
  readonly scope: ScheduleEventScopeValue;
  readonly startsOn: string;
  readonly endsOn: string;
  readonly isAllDay: boolean;
  readonly startMinute: number | null;
  readonly endMinute: number | null;
  readonly spaceId: number | null;
  readonly responsibleMemberId: number | null;
  readonly recurrence?: RecurrencePattern;
  readonly recurrenceCount?: number;
}

export interface CheckEventConflictsResult extends ConflictReport {
  readonly suggestedDates: readonly SuggestedDateSlot[];
  readonly occurrenceCount: number;
}

@Injectable()
export class CheckEventConflictsUseCase {
  constructor(
    @Inject(PLANNING_READER) private readonly reader: PlanningReader,
    private readonly evaluator: ConflictEvaluator,
  ) {}

  async execute(
    tenant: TenantContext,
    command: CheckEventConflictsCommand,
  ): Promise<CheckEventConflictsResult> {
    const scope = requireCongregationScope(
      tenant,
      'verificar cruces en el cronograma',
    );
    assertPlanningYear(command.year);
    const window = normalizeAndAssertTimeWindow({
      startsOn: command.startsOn,
      endsOn: command.endsOn,
      isAllDay: command.isAllDay,
      startMinute: command.startMinute,
      endMinute: command.endMinute,
    });
    assertDateWithinScheduleYear(window.startsOn, command.year, 'el evento');

    const [space, yearEvents] = await Promise.all([
      command.spaceId !== null && command.spaceId !== undefined
        ? this.reader.findSpaceById(scope, command.spaceId)
        : Promise.resolve(null),
      this.reader.listEvents(scope, { year: command.year }),
    ]);

    const normalizedTitle = comparableText(command.title);
    const occurrences = generateRecurrenceOccurrences(
      window.startsOn,
      window.endsOn,
      command.recurrence ?? 'NONE',
      command.recurrenceCount ?? 1,
      command.year,
    );
    const snapshots = activeSnapshots(yearEvents);
    const reports = occurrences.map((occ) =>
      this.evaluator.evaluate(
        buildCandidate({
          excludeEventId: command.excludeEventId,
          directiveId: command.directiveId,
          normalizedTitle,
          scope: command.scope,
          startsOn: occ.startsOn,
          endsOn: occ.endsOn,
          isAllDay: window.isAllDay,
          startMinute: window.startMinute,
          endMinute: window.endMinute,
          space,
          responsibleMemberId: command.responsibleMemberId,
        }),
        snapshots,
      ),
    );
    const report = aggregateConflictReports(reports);
    const firstCandidate = buildCandidate({
      excludeEventId: command.excludeEventId,
      directiveId: command.directiveId,
      normalizedTitle,
      scope: command.scope,
      startsOn: occurrences[0].startsOn,
      endsOn: occurrences[0].endsOn,
      isAllDay: window.isAllDay,
      startMinute: window.startMinute,
      endMinute: window.endMinute,
      space,
      responsibleMemberId: command.responsibleMemberId,
    });
    const suggestedDates =
      report.severity === 'NONE'
        ? []
        : this.evaluator.suggestAlternativeDates(
            firstCandidate,
            snapshots,
            command.year,
            3,
          );

    return {
      ...report,
      suggestedDates,
      occurrenceCount: occurrences.length,
    };
  }
}
