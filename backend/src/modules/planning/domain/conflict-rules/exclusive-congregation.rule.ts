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

/** Alerta no bloqueante cuando un evento de alcance general congregacional coincide con otra actividad. */
export class ExclusiveCongregationRule implements ConflictRule {
  readonly code = 'EXCLUSIVE_CONGREGATION_CONFLICT' as const;

  evaluate(
    candidate: ConflictCandidate,
    overlappingEvents: readonly ExistingEventSnapshot[],
  ): ConflictFinding[] {
    return overlappingEvents
      .filter(
        (existing) =>
          !isDuplicate(candidate, existing) &&
          (candidate.scope === 'CONGREGATION_WIDE' ||
            existing.scope === 'CONGREGATION_WIDE'),
      )
      .map((existing) => ({
        code: this.code,
        severity: 'WARNING',
        message: `Coincide con actividad general congregacional «${existing.title}» (${existing.directiveName}, ${formatTimeRange(existing)}).`,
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
