import { formatTimeRange } from '../time-window.js';
import type {
  ConflictCandidate,
  ConflictFinding,
  ConflictRule,
  ExistingEventSnapshot,
} from './conflict-rule.interface.js';

/** Alerta no bloqueante para visibilizar actividades simultáneas de otra directiva en el mismo horario. */
export class CrossDirectiveConcurrencyRule implements ConflictRule {
  readonly code = 'CROSS_DIRECTIVE_CONCURRENCY' as const;

  evaluate(
    candidate: ConflictCandidate,
    overlappingEvents: readonly ExistingEventSnapshot[],
  ): ConflictFinding[] {
    return overlappingEvents
      .filter(
        (existing) =>
          existing.directiveId !== candidate.directiveId &&
          candidate.scope !== 'CONGREGATION_WIDE' &&
          existing.scope !== 'CONGREGATION_WIDE',
      )
      .map((existing) => ({
        code: this.code,
        severity: 'WARNING',
        message: `Actividad simultánea con ${existing.directiveName}: «${existing.title}» (${formatTimeRange(existing)}).`,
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
