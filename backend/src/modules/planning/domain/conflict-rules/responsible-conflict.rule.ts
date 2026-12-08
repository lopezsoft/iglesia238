import { formatTimeRange } from '../time-window.js';
import type {
  ConflictCandidate,
  ConflictFinding,
  ConflictRule,
  ExistingEventSnapshot,
} from './conflict-rule.interface.js';

function isDuplicate(
  candidate: ConflictCandidate,
  existing: ExistingEventSnapshot,
): boolean {
  return (
    existing.directiveId === candidate.directiveId &&
    existing.normalizedTitle === candidate.normalizedTitle
  );
}

/** Alerta no bloqueante cuando un mismo miembro figura como coordinador en dos eventos simultáneos. */
export class ResponsibleConflictRule implements ConflictRule {
  readonly code = 'RESPONSIBLE_CONFLICT' as const;

  evaluate(
    candidate: ConflictCandidate,
    overlappingEvents: readonly ExistingEventSnapshot[],
  ): ConflictFinding[] {
    if (candidate.responsibleMemberId === null) {
      return [];
    }
    return overlappingEvents
      .filter(
        (existing) =>
          !isDuplicate(candidate, existing) &&
          existing.responsibleMemberId === candidate.responsibleMemberId,
      )
      .map((existing) => ({
        code: this.code,
        severity: 'WARNING',
        message: `El mismo coordinador (${existing.responsibleMemberName ?? 'miembro asignado'}) ya dirige «${existing.title}» (${existing.directiveName}) a esa hora.`,
        conflictingEventId: existing.id,
        conflictingEventTitle: existing.title,
        conflictingDirectiveId: existing.directiveId,
        conflictingDirectiveName: existing.directiveName,
        conflictingStartsOn: existing.startsOn,
        conflictingEndsOn: existing.endsOn,
        conflictingTimeRange: formatTimeRange(existing),
        conflictingSpaceName: existing.spaceName,
      }));
  }
}
