import { comparableText } from '../../../../common/text/comparable-text.js';
import {
  computeDedupFingerprint,
  generateRecurrenceOccurrences,
  normalizeAndAssertTimeWindow,
  windowsOverlap,
} from '../time-window.js';
import { parseWorkPlanCsv } from '../work-plan-csv.parser.js';
import { ConflictEvaluator } from './conflict-evaluator.js';
import type {
  ConflictCandidate,
  ExistingEventSnapshot,
} from './conflict-rule.interface.js';

function existingEvent(
  overrides: Partial<ExistingEventSnapshot> = {},
): ExistingEventSnapshot {
  return {
    id: 1,
    directiveId: 10,
    directiveName: 'Jóvenes',
    title: 'Vigilia Juvenil',
    normalizedTitle: 'vigilia juvenil',
    scope: 'CONGREGATION_WIDE',
    startsOn: '2026-07-18',
    endsOn: '2026-07-18',
    isAllDay: false,
    startMinute: 19 * 60,
    endMinute: 22 * 60,
    spaceId: 5,
    spaceName: 'Templo Principal',
    spaceIsExclusive: true,
    responsibleMemberId: 100,
    responsibleMemberName: 'Carlos Pérez',
    ...overrides,
  };
}

function candidate(
  overrides: Partial<ConflictCandidate> = {},
): ConflictCandidate {
  return {
    directiveId: 10,
    normalizedTitle: 'vigilia juvenil',
    scope: 'CONGREGATION_WIDE',
    startsOn: '2026-07-18',
    endsOn: '2026-07-18',
    isAllDay: false,
    startMinute: 19 * 60,
    endMinute: 22 * 60,
    spaceId: 5,
    spaceIsExclusive: true,
    responsibleMemberId: 100,
    ...overrides,
  };
}

describe('ConflictEvaluator & time-window', () => {
  const evaluator = new ConflictEvaluator();

  it('blocks only exact duplicate events for the same directive', () => {
    const report = evaluator.evaluate(
      candidate({ normalizedTitle: comparableText('  VIGILÍA   juvenil ') }),
      [existingEvent()],
    );

    expect(report.hasBlocking).toBe(true);
    expect(report.severity).toBe('BLOCKING');
    expect(report.blocking.map((f) => f.code)).toEqual(['DUPLICATE_EVENT']);
    expect(report.warnings).toHaveLength(0);
  });

  it('emits non-blocking WARNING for simultaneous events across different directives, spaces and responsibles', () => {
    const report = evaluator.evaluate(
      candidate({
        directiveId: 20,
        normalizedTitle: 'taller de damas dorcas',
        scope: 'DIRECTIVE_ONLY',
        spaceId: 5,
        spaceIsExclusive: true,
        responsibleMemberId: 100,
      }),
      [existingEvent()],
    );

    expect(report.hasBlocking).toBe(false);
    expect(report.hasWarnings).toBe(true);
    expect(report.severity).toBe('WARNING');
    expect(report.warnings.map((w) => w.code)).toEqual(
      expect.arrayContaining([
        'SPACE_CONFLICT',
        'EXCLUSIVE_CONGREGATION_CONFLICT',
        'RESPONSIBLE_CONFLICT',
      ]),
    );
  });

  it('emits CROSS_DIRECTIVE_CONCURRENCY warning even in separate rooms and non-congregation scopes', () => {
    const report = evaluator.evaluate(
      candidate({
        directiveId: 20,
        normalizedTitle: 'reunion dorcas',
        scope: 'DIRECTIVE_ONLY',
        spaceId: 8,
        responsibleMemberId: 200,
      }),
      [
        existingEvent({
          scope: 'DIRECTIVE_ONLY',
          spaceId: 9,
          spaceName: 'Salón Juvenil',
          responsibleMemberId: 101,
        }),
      ],
    );

    expect(report.hasBlocking).toBe(false);
    expect(report.hasWarnings).toBe(true);
    expect(report.warnings.map((w) => w.code)).toEqual([
      'CROSS_DIRECTIVE_CONCURRENCY',
    ]);
  });

  it('ignores adjacent non-overlapping intervals on the same day and respects excludeEventId', () => {
    const adjacent = evaluator.evaluate(
      candidate({
        directiveId: 20,
        normalizedTitle: 'culto vespertino',
        startMinute: 22 * 60,
        endMinute: 23 * 60,
      }),
      [existingEvent()],
    );
    expect(adjacent.severity).toBe('NONE');

    const selfExcluded = evaluator.evaluate(candidate({ excludeEventId: 1 }), [
      existingEvent(),
    ]);
    expect(selfExcluded.severity).toBe('NONE');
  });

  it('handles multi-day retreat windows without false overlap after end minute on the last day', () => {
    const retreat = {
      startsOn: '2026-08-14',
      endsOn: '2026-08-16',
      isAllDay: false,
      startMinute: 18 * 60,
      endMinute: 14 * 60,
    };
    const saturdayWorkshop = {
      startsOn: '2026-08-15',
      endsOn: '2026-08-15',
      isAllDay: false,
      startMinute: 9 * 60,
      endMinute: 11 * 60,
    };
    const sundayNight = {
      startsOn: '2026-08-16',
      endsOn: '2026-08-16',
      isAllDay: false,
      startMinute: 18 * 60,
      endMinute: 20 * 60,
    };

    expect(windowsOverlap(retreat, saturdayWorkshop)).toBe(true);
    expect(windowsOverlap(retreat, sundayNight)).toBe(false);
  });

  it('validates invalid daily windows and builds deterministic fingerprints + recurrences', () => {
    expect(() =>
      normalizeAndAssertTimeWindow({
        startsOn: '2026-07-18',
        endsOn: '2026-07-18',
        isAllDay: false,
        startMinute: 19 * 60,
        endMinute: 18 * 60,
      }),
    ).toThrow(/posterior/i);

    const fp1 = computeDedupFingerprint({
      directiveId: 1,
      normalizedTitle: 'culto',
      startsOn: '2026-01-31',
      endsOn: '2026-01-31',
      isAllDay: true,
      startMinute: null,
      endMinute: null,
    });
    expect(fp1).toHaveLength(64);

    const occ = generateRecurrenceOccurrences(
      '2026-01-31',
      '2026-01-31',
      'MONTHLY',
      3,
      2026,
    );
    expect(occ).toEqual([
      { startsOn: '2026-01-31', endsOn: '2026-01-31' },
      { startsOn: '2026-02-28', endsOn: '2026-02-28' },
      { startsOn: '2026-03-31', endsOn: '2026-03-31' },
    ]);
  });

  it('suggests nearby clean dates within the same year', () => {
    const slots = evaluator.suggestAlternativeDates(
      candidate(),
      [existingEvent()],
      2026,
      2,
    );
    expect(slots).toHaveLength(2);
    expect(slots[0].startsOn).not.toBe('2026-07-18');
    expect(slots[0].startsOn.startsWith('2026-')).toBe(true);
  });

  it('parses semicolon CSV with BOM, DD/MM/YYYY dates and collects row errors cleanly', () => {
    const csv = [
      '\uFEFFtitulo;fecha_inicio;fecha_fin;hora_inicio;hora_fin;todo_el_dia;categoria;alcance;espacio;presupuesto_estimado;descripcion',
      'Confraternidad Juvenil;15/08/2026;;18:00;21:00;NO;Campaña;Toda la iglesia;Templo Principal;1500000;Con invitados',
      'Fila mala;2026-02-31;;10:00;11:00;NO;Otro;Interno;;0;',
      'Retiro Anual;2026-10-10;2026-10-12;;;SI;Retiro;Externo;Finca La Primavera;;3 días',
    ].join('\r\n');

    const parsed = parseWorkPlanCsv(csv);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rowErrors).toHaveLength(1);
    expect(parsed.rowErrors[0].rowNumber).toBe(3);
    expect(parsed.rows[0]).toMatchObject({
      title: 'Confraternidad Juvenil',
      proposedStartsOn: '2026-08-15',
      proposedEndsOn: '2026-08-15',
      category: 'CAMPAIGN',
      scope: 'CONGREGATION_WIDE',
      estimatedBudget: 1500000,
    });
    expect(parsed.rows[1].isAllDay).toBe(true);
    expect(parsed.rows[1].proposedEndsOn).toBe('2026-10-12');
  });
});
