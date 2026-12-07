import type { ScheduleEventScopeValue } from '../planning.models.js';

export type ConflictSeverity = 'WARNING' | 'BLOCKING';

export type ConflictCode =
  | 'DUPLICATE_EVENT'
  | 'SPACE_CONFLICT'
  | 'EXCLUSIVE_CONGREGATION_CONFLICT'
  | 'RESPONSIBLE_CONFLICT'
  | 'DIRECTIVE_OVERLAP'
  | 'CROSS_DIRECTIVE_CONCURRENCY';

export interface ConflictCandidate {
  readonly excludeEventId?: number | null;
  readonly directiveId: number;
  readonly normalizedTitle: string;
  readonly scope: ScheduleEventScopeValue;
  readonly startsOn: string;
  readonly endsOn: string;
  readonly isAllDay: boolean;
  readonly startMinute: number | null;
  readonly endMinute: number | null;
  readonly spaceId: number | null;
  readonly spaceIsExclusive: boolean;
  readonly responsibleMemberId: number | null;
}

export interface ExistingEventSnapshot {
  readonly id: number;
  readonly directiveId: number;
  readonly directiveName: string;
  readonly title: string;
  readonly normalizedTitle: string;
  readonly scope: ScheduleEventScopeValue;
  readonly startsOn: string;
  readonly endsOn: string;
  readonly isAllDay: boolean;
  readonly startMinute: number | null;
  readonly endMinute: number | null;
  readonly spaceId: number | null;
  readonly spaceName: string | null;
  readonly spaceIsExclusive: boolean;
  readonly responsibleMemberId: number | null;
  readonly responsibleMemberName: string | null;
}

export interface ConflictFinding {
  readonly code: ConflictCode;
  readonly severity: ConflictSeverity;
  readonly message: string;
  readonly conflictingEventId: number;
  readonly conflictingEventTitle: string;
  readonly conflictingDirectiveId: number;
  readonly conflictingDirectiveName: string;
  readonly conflictingStartsOn: string;
  readonly conflictingEndsOn: string;
  readonly conflictingTimeRange: string;
  readonly conflictingSpaceName: string | null;
}

export interface ConflictReport {
  readonly severity: 'NONE' | ConflictSeverity;
  readonly hasBlocking: boolean;
  readonly hasWarnings: boolean;
  readonly findings: readonly ConflictFinding[];
  readonly blocking: readonly ConflictFinding[];
  readonly warnings: readonly ConflictFinding[];
}

export interface ConflictRule {
  readonly code: ConflictCode;
  evaluate(
    candidate: ConflictCandidate,
    overlappingEvents: readonly ExistingEventSnapshot[],
  ): ConflictFinding[];
}
