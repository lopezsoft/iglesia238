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

/** Alerta no bloqueante cuando dos eventos distintos reservan el mismo espacio físico exclusivo. */
export class SpaceConflictRule implements ConflictRule {
  readonly code = 'SPACE_CONFLICT' as const;

  evaluate(
    candidate: ConflictCandidate,
    overlappingEvents: readonly ExistingEventSnapshot[],
  ): ConflictFinding[] {
    if (candidate.spaceId === null || !candidate.spaceIsExclusive) {
      return [];
    }
    return overlappingEvents
      .filter(
        (existing) =>
          !isDuplicate(candidate, existing) &&
          existing.spaceId === candidate.spaceId &&
          existing.spaceIsExclusive,
      )
      .map((existing) => ({
        code: this.code,
        severity: 'WARNING',
        message: `El espacio «${existing.spaceName ?? 'Espacio reservado'}» coincide en horario con «${existing.title}» (${existing.directiveName}).`,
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
