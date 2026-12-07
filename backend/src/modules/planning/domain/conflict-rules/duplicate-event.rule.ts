import { formatTimeRange } from '../time-window.js';
import type {
  ConflictCandidate,
  ConflictFinding,
  ConflictRule,
  ExistingEventSnapshot,
} from './conflict-rule.interface.js';

/** Única regla bloqueante: impide duplicar el mismo evento exacto de la misma directiva en horario solapado. */
export class DuplicateEventRule implements ConflictRule {
  readonly code = 'DUPLICATE_EVENT' as const;

  evaluate(
    candidate: ConflictCandidate,
    overlappingEvents: readonly ExistingEventSnapshot[],
  ): ConflictFinding[] {
    return overlappingEvents
      .filter(
        (existing) =>
          existing.directiveId === candidate.directiveId &&
          existing.normalizedTitle === candidate.normalizedTitle,
      )
      .map((existing) => ({
        code: this.code,
        severity: 'BLOCKING',
        message: `Ya existe la actividad idéntica «${existing.title}» para ${existing.directiveName} en esa fecha y franja horaria.`,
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
