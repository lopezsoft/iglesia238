import {
  BusinessRuleException,
  ConflictDomainException,
  InvalidInputException,
  NotFoundDomainException,
} from '../../../../common/errors/domain.exception.js';
import type { Transaction } from '../../../../common/persistence/transaction.js';
import type { TenantScope } from '../../../../common/tenancy/tenant-scope.js';
import {
  ConflictEvaluator,
} from '../../domain/conflict-rules/conflict-evaluator.js';
import type {
  ConflictCandidate,
  ConflictFinding,
  ConflictReport,
  ExistingEventSnapshot,
} from '../../domain/conflict-rules/conflict-rule.interface.js';
import type {
  AnnualScheduleData,
  CongregationSpaceData,
  ScheduleEventData,
  ScheduleEventScopeValue,
} from '../../domain/planning.models.js';
import type { BudgetLookupPort, GovernanceLookupPort } from '../ports/lookups.port.js';
import type { PlanningReader } from '../ports/planning.repository.port.js';

export const MIN_PLANNING_YEAR = 2000;
export const MAX_PLANNING_YEAR = 2100;

export function assertPlanningYear(year: number): void {
  if (
    !Number.isInteger(year) ||
    year < MIN_PLANNING_YEAR ||
    year > MAX_PLANNING_YEAR
  ) {
    throw new InvalidInputException(
      'El año del cronograma no es válido.',
      'INVALID_YEAR',
    );
  }
}

export function assertDateWithinScheduleYear(
  startsOn: string,
  targetYear: number,
  label = 'la actividad',
): void {
  const startYear = Number(startsOn.slice(0, 4));
  if (startYear !== targetYear) {
    throw new BusinessRuleException(
      `La fecha de inicio de ${label} (${startsOn}) debe corresponder al año ${targetYear}.`,
      'EVENT_OUTSIDE_SCHEDULE_YEAR',
    );
  }
}

export function toExistingSnapshot(
  event: ScheduleEventData,
): ExistingEventSnapshot {
  return {
    id: event.id,
    directiveId: event.directiveId,
    directiveName: event.directiveName,
    title: event.title,
    normalizedTitle: event.normalizedTitle,
    scope: event.scope,
    startsOn: event.startsOn,
    endsOn: event.endsOn,
    isAllDay: event.isAllDay,
    startMinute: event.startMinute,
    endMinute: event.endMinute,
    spaceId: event.spaceId,
    spaceName: event.spaceName,
    spaceIsExclusive: event.spaceIsExclusive,
    responsibleMemberId: event.responsibleMemberId,
    responsibleMemberName: event.responsibleMemberName,
  };
}

export function activeSnapshots(
  events: readonly ScheduleEventData[],
): ExistingEventSnapshot[] {
  return events
    .filter((event) => event.status !== 'CANCELLED')
    .map(toExistingSnapshot);
}

/** Merges multiple ConflictReports without losing unique warnings or blocking rows. */
export function aggregateConflictReports(
  reports: readonly ConflictReport[],
): ConflictReport {
  const blocking: ConflictFinding[] = [];
  const warnings: ConflictFinding[] = [];
  const seen = new Set<string>();

  for (const report of reports) {
    for (const finding of report.findings) {
      const key = `${finding.code}:${finding.conflictingEventId}:${finding.conflictingStartsOn}:${finding.conflictingTimeRange}`;
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      if (finding.severity === 'BLOCKING') {
        blocking.push(finding);
      } else {
        warnings.push(finding);
      }
    }
  }

  const findings = [...blocking, ...warnings];
  const severity =
    blocking.length > 0 ? 'BLOCKING' : warnings.length > 0 ? 'WARNING' : 'NONE';
  return {
    severity,
    hasBlocking: blocking.length > 0,
    hasWarnings: warnings.length > 0,
    findings,
    blocking,
    warnings,
  };
}

export function assertNoBlockingOrUnconfirmedWarnings(
  report: ConflictReport,
  acknowledgeWarnings: boolean,
): void {
  if (report.hasBlocking) {
    throw new ConflictDomainException(
      report.blocking[0].message,
      'DUPLICATE_EVENT',
      { blocking: report.blocking, warnings: report.warnings },
    );
  }
  if (report.hasWarnings && !acknowledgeWarnings) {
    throw new ConflictDomainException(
      `Existen ${report.warnings.length} advertencia(s) por actividades simultáneas en la misma fecha y horario. Revísalas y confírmalas si deseas programarlas juntas.`,
      'WARNING_CONFIRMATION_REQUIRED',
      { warnings: report.warnings },
    );
  }
}

export function isPrismaUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code: unknown }).code === 'P2002'
  );
}

export function emptyAnnualSchedule(year: number): AnnualScheduleData {
  return {
    id: null,
    year,
    status: 'DRAFT',
    approvalActaRef: null,
    approvedAt: null,
    approvedByName: null,
    publishedAt: null,
    closedAt: null,
    notes: null,
  };
}

export interface ValidatedEventReferences {
  readonly directiveId: number;
  readonly space: CongregationSpaceData | null;
  readonly responsibleMemberId: number | null;
  readonly budgetLineId: number | null;
}

export async function resolveEventReferences(
  scope: TenantScope,
  input: {
    readonly directiveId: number;
    readonly spaceId: number | null;
    readonly responsibleMemberId: number | null;
    readonly budgetLineId: number | null;
  },
  deps: {
    readonly reader: PlanningReader;
    readonly governance: GovernanceLookupPort;
    readonly budgets: BudgetLookupPort;
  },
  tx?: Transaction,
): Promise<ValidatedEventReferences> {
  const directive = await deps.governance.findDirective(
    scope,
    input.directiveId,
  );
  if (!directive) {
    throw new NotFoundDomainException(
      'La directiva o comité indicado no existe en la sede.',
    );
  }

  let space: CongregationSpaceData | null = null;
  if (input.spaceId !== null) {
    space = await deps.reader.findSpaceById(scope, input.spaceId, tx);
    if (!space) {
      throw new NotFoundDomainException(
        'El espacio físico indicado no existe en la sede.',
      );
    }
    if (!space.isActive) {
      throw new BusinessRuleException(
        `El espacio «${space.name}» está inactivo para nuevas asignaciones.`,
        'SPACE_INACTIVE',
      );
    }
  }

  if (input.responsibleMemberId !== null) {
    const member = await deps.governance.findMember(
      scope,
      input.responsibleMemberId,
    );
    if (!member) {
      throw new NotFoundDomainException(
        'El miembro coordinador indicado no existe en la sede.',
      );
    }
  }

  if (input.budgetLineId !== null) {
    const line = await deps.budgets.findCommitteeLine(
      scope,
      input.budgetLineId,
    );
    if (!line) {
      throw new NotFoundDomainException(
        'La línea presupuestal indicada no existe en la sede.',
      );
    }
  }

  return {
    directiveId: directive.id,
    space,
    responsibleMemberId: input.responsibleMemberId,
    budgetLineId: input.budgetLineId,
  };
}

export function buildCandidate(input: {
  readonly excludeEventId?: number | null;
  readonly directiveId: number;
  readonly normalizedTitle: string;
  readonly scope: ScheduleEventScopeValue;
  readonly startsOn: string;
  readonly endsOn: string;
  readonly isAllDay: boolean;
  readonly startMinute: number | null;
  readonly endMinute: number | null;
  readonly space: CongregationSpaceData | null;
  readonly responsibleMemberId: number | null;
}): ConflictCandidate {
  return {
    excludeEventId: input.excludeEventId ?? null,
    directiveId: input.directiveId,
    normalizedTitle: input.normalizedTitle,
    scope: input.scope,
    startsOn: input.startsOn,
    endsOn: input.endsOn,
    isAllDay: input.isAllDay,
    startMinute: input.startMinute,
    endMinute: input.endMinute,
    spaceId: input.space?.id ?? null,
    spaceIsExclusive: input.space?.isExclusive ?? false,
    responsibleMemberId: input.responsibleMemberId,
  };
}

export function evaluateAgainstEvents(
  evaluator: ConflictEvaluator,
  candidate: ConflictCandidate,
  events: readonly ScheduleEventData[],
): ConflictReport {
  return evaluator.evaluate(candidate, activeSnapshots(events));
}
