import { Injectable } from '@nestjs/common';
import {
  dayIndexOf,
  isoDateFromDayIndex,
  windowsOverlap,
} from '../time-window.js';
import type {
  ConflictCandidate,
  ConflictFinding,
  ConflictReport,
  ConflictRule,
  ExistingEventSnapshot,
} from './conflict-rule.interface.js';
import { CrossDirectiveConcurrencyRule } from './cross-directive-concurrency.rule.js';
import { DirectiveOverlapRule } from './directive-overlap.rule.js';
import { DuplicateEventRule } from './duplicate-event.rule.js';
import { ExclusiveCongregationRule } from './exclusive-congregation.rule.js';
import { ResponsibleConflictRule } from './responsible-conflict.rule.js';
import { SpaceConflictRule } from './space-conflict.rule.js';

export interface SuggestedDateSlot {
  readonly startsOn: string;
  readonly endsOn: string;
}

/**
 * Composite / Chain of Specification rules evaluating exact duplicates (BLOCKING)
 * and simultaneous activities across directives/spaces/responsibles (WARNING).
 */
@Injectable()
export class ConflictEvaluator {
  private readonly rules: readonly ConflictRule[] = [
    new DuplicateEventRule(),
    new SpaceConflictRule(),
    new ExclusiveCongregationRule(),
    new ResponsibleConflictRule(),
    new DirectiveOverlapRule(),
    new CrossDirectiveConcurrencyRule(),
  ];

  evaluate(
    candidate: ConflictCandidate,
    existingEvents: readonly ExistingEventSnapshot[],
  ): ConflictReport {
    const overlapping = existingEvents.filter((existing) => {
      if (
        candidate.excludeEventId !== null &&
        candidate.excludeEventId !== undefined &&
        existing.id === candidate.excludeEventId
      ) {
        return false;
      }
      return windowsOverlap(candidate, existing);
    });

    const findings: ConflictFinding[] = [];
    for (const rule of this.rules) {
      findings.push(...rule.evaluate(candidate, overlapping));
    }

    const blocking = findings.filter((f) => f.severity === 'BLOCKING');
    const warnings = findings.filter((f) => f.severity === 'WARNING');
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

  /** Proposes nearby dates within the same calendar year that have zero warnings or blocking conflicts. */
  suggestAlternativeDates(
    candidate: ConflictCandidate,
    existingEvents: readonly ExistingEventSnapshot[],
    targetYear: number,
    maxSuggestions = 3,
  ): SuggestedDateSlot[] {
    const baseStart = dayIndexOf(candidate.startsOn);
    const span = dayIndexOf(candidate.endsOn) - baseStart;
    const suggestions: SuggestedDateSlot[] = [];
    const seen = new Set<string>([candidate.startsOn]);

    // Check +-1..30 days (preferring same weekday offset +=7 first, then nearest day).
    const offsets: number[] = [];
    for (let week = 1; week <= 5; week++) {
      offsets.push(week * 7, -week * 7);
    }
    for (let day = 1; day <= 21; day++) {
      if (day % 7 !== 0) {
        offsets.push(day, -day);
      }
    }

    for (const offset of offsets) {
      if (suggestions.length >= maxSuggestions) {
        break;
      }
      const nextStart = isoDateFromDayIndex(baseStart + offset);
      const nextEnd = isoDateFromDayIndex(baseStart + offset + span);
      if (
        seen.has(nextStart) ||
        Number(nextStart.slice(0, 4)) !== targetYear ||
        Number(nextEnd.slice(0, 4)) !== targetYear
      ) {
        continue;
      }
      seen.add(nextStart);
      const report = this.evaluate(
        { ...candidate, startsOn: nextStart, endsOn: nextEnd },
        existingEvents,
      );
      if (report.severity === 'NONE') {
        suggestions.push({ startsOn: nextStart, endsOn: nextEnd });
      }
    }

    return suggestions;
  }
}
