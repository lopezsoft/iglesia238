import {
  buildDayColumnLayout,
  buildMonthWeekRows,
  buildYearGrid,
  type CalendarEntry,
} from './calendar-grid.helper';

function entry(overrides: Partial<CalendarEntry>): CalendarEntry {
  return {
    kind: 'event',
    key: `ev-${overrides.eventId ?? 1}`,
    eventId: 1,
    workPlanItemId: null,
    directiveId: 10,
    directiveName: 'Jóvenes',
    toneIndex: 0,
    title: 'Culto Juvenil',
    startsOn: '2026-06-20',
    endsOn: '2026-06-20',
    isAllDay: false,
    startMinute: 19 * 60,
    endMinute: 21 * 60,
    spaceId: 1,
    spaceName: 'Templo Principal',
    externalLocation: null,
    status: 'CONFIRMED',
    hasWarnings: false,
    isProposed: false,
    eventRef: null,
    proposedRef: null,
    ...overrides,
  };
}

describe('calendar-grid.helper', () => {
  it('generates 12 months with leap-year aware dates and per-day dots', () => {
    const yearGrid = buildYearGrid(2028, [
      entry({ eventId: 1, key: 'ev-1', startsOn: '2028-02-29', endsOn: '2028-02-29', isAllDay: true }),
    ]);
    expect(yearGrid).toHaveLength(12);
    expect(yearGrid[1].title).toBe('Febrero');
    expect(yearGrid[1].totalEntriesCount).toBe(1);
    const feb29 = yearGrid[1].weeks.flat().find((d) => d.isoDate === '2028-02-29');
    expect(feb29?.entries).toHaveLength(1);
  });

  it('packs continuous multi-day bars and tracks exact +N overflow instead of silently truncating', () => {
    const items: CalendarEntry[] = [
      entry({ eventId: 1, key: 'ev-1', title: 'Campamento', startsOn: '2026-06-19', endsOn: '2026-06-21', isAllDay: true }),
      entry({ eventId: 2, key: 'ev-2', title: 'Reunión A', startsOn: '2026-06-20', endsOn: '2026-06-20' }),
      entry({ eventId: 3, key: 'ev-3', title: 'Reunión B', startsOn: '2026-06-20', endsOn: '2026-06-20', directiveId: 20 }),
      entry({ eventId: 4, key: 'ev-4', title: 'Reunión C', startsOn: '2026-06-20', endsOn: '2026-06-20', directiveId: 30 }),
    ];

    // Max 2 visible lanes -> Campamento + Reunión A shown, Reunión B y C counted in hiddenCountByCol
    const weeks = buildMonthWeekRows(2026, 5, items, 2);
    const juneWeek = weeks.find((w) => w.days.some((d) => d.isoDate === '2026-06-20'))!;
    const satCol = juneWeek.days.findIndex((d) => d.isoDate === '2026-06-20');
    const campBar = juneWeek.visibleBars.find((b) => b.entry.key === 'ev-1')!;
    expect(campBar.span).toBe(3);
    expect(juneWeek.hiddenCountByCol[satCol]).toBe(2);
  });

  it('places simultaneous events in parallel columns via sweep-line without overlapping boxes', () => {
    const layout = buildDayColumnLayout('2026-06-20', [
      entry({ eventId: 1, key: 'ev-1', title: 'Dorcas', directiveId: 11, startMinute: 19 * 60, endMinute: 21 * 60 }),
      entry({ eventId: 2, key: 'ev-2', title: 'Jóvenes', directiveId: 12, startMinute: 19 * 60, endMinute: 20 * 60 }),
    ]);

    expect(layout.timedPlacements).toHaveLength(2);
    expect(layout.timedPlacements[0].widthPct).toBe(50);
    expect(layout.timedPlacements[1].widthPct).toBe(50);
    expect(layout.timedPlacements[0].leftPct).not.toBe(layout.timedPlacements[1].leftPct);
  });
});
