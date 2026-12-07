import { formatTimeRange } from '../time-window.js';
import type {
  ConflictCandidate,
  ConflictFinding,
  ConflictRule,
  ExistingEventSnapshot,
} from './conflict-rule.interface.js';

/** Alerta no bloqueante cuando la misma directiva tiene dos actividades distintas a la misma hora. */
export class DirectiveOverlapRule implements ConflictRule {
  readonly code = 'DIRECTIVE_OVERLAP' as const;

  evaluate(
    candidate: ConflictCandidate,
    overlappingEvents: readonly ExistingEventSnapshot[],
  ): ConflictFinding[] {
    return overlappingEvents
      .filter(
        (existing) =>
          existing.directiveId === candidate.directiveId &&
          existing.normalizedTitle !== candidate.normalizedTitle,
      )
      .map((existing) => ({
        code: this.code,
        severity: 'WARNING',
        message: `${existing.directiveName} ya tiene otra actividad simultánea («${existing.title}», ${formatTimeRange(existing)}).`,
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
