import { ProposedCalendarItem, ScheduleEvent, ScheduleEventStatus } from './planning.models';

export const MONTH_NAMES_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
] as const;

export const WEEKDAY_SHORT_LABELS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'] as const;
export const WEEKDAY_FULL_LABELS = [
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
  'Domingo',
] as const;

const MS_PER_DAY = 86_400_000;

/** Unified calendar entry shown across Year, Month, Week, Day and Agenda views. */
export interface CalendarEntry {
  readonly kind: 'event' | 'proposed';
  readonly key: string;
  readonly eventId: number | null;
  readonly workPlanItemId: number | null;
  readonly directiveId: number;
  readonly directiveName: string;
  readonly toneIndex: number;
  readonly title: string;
  readonly startsOn: string;
  readonly endsOn: string;
  readonly isAllDay: boolean;
  readonly startMinute: number | null;
  readonly endMinute: number | null;
  readonly spaceId: number | null;
  readonly spaceName: string | null;
  readonly externalLocation: string | null;
  readonly status: ScheduleEventStatus | 'PROPOSED_ITEM';
  readonly hasWarnings: boolean;
  readonly isProposed: boolean;
  readonly eventRef: ScheduleEvent | null;
  readonly proposedRef: ProposedCalendarItem | null;
}

export interface MonthDayCell {
  readonly isoDate: string;
  readonly dayOfMonth: number;
  readonly inMonth: boolean;
  readonly entries: readonly CalendarEntry[];
  readonly toneDots: readonly number[];
  readonly hasWarnings: boolean;
  readonly hasMultiDay: boolean;
}

export interface YearMonthCard {
  readonly year: number;
  readonly monthIndex: number;
  readonly title: string;
  readonly weeks: readonly (readonly MonthDayCell[])[];
  readonly totalEntriesCount: number;
}

export interface MonthBarSegment {
  readonly entry: CalendarEntry;
  readonly startCol: number;
  readonly span: number;
  readonly lane: number;
  readonly isStart: boolean;
  readonly isEnd: boolean;
}

export interface MonthWeekRow {
  readonly days: readonly MonthDayCell[];
  readonly visibleBars: readonly MonthBarSegment[];
  readonly hiddenCountByCol: readonly number[];
  readonly laneCount: number;
}

export interface TimedEventPlacement {
  readonly entry: CalendarEntry;
  readonly topPct: number;
  readonly heightPct: number;
  readonly leftPct: number;
  readonly widthPct: number;
  readonly startLabel: string;
  readonly endLabel: string;
}

export interface DayColumnLayout {
  readonly isoDate: string;
  readonly weekdayLabel: string;
  readonly dayNumber: number;
  readonly allDayEntries: readonly CalendarEntry[];
  readonly timedPlacements: readonly TimedEventPlacement[];
}

export function normalizeSearch(value: string): string {
  return value
    .trim()
    .replace(/\s+/g, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function directiveToneIndex(directiveId: number, orderedIds: readonly number[]): number {
  const idx = orderedIds.indexOf(directiveId);
  return (idx >= 0 ? idx : Math.abs(directiveId)) % 8;
}

export function dayIndexOfIso(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / MS_PER_DAY);
}

export function isoFromDayIndex(dayIdx: number): string {
  return new Date(dayIdx * MS_PER_DAY).toISOString().slice(0, 10);
}

export function addDaysIso(isoDate: string, days: number): string {
  return isoFromDayIndex(dayIndexOfIso(isoDate) + days);
}

export function mondayOfWeekIso(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const utcDay = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const offset = (utcDay + 6) % 7;
  return addDaysIso(isoDate, -offset);
}

export function formatMinuteLabel(minute: number): string {
  const clamped = Math.max(0, Math.min(1440, Math.trunc(minute)));
  const hh = String(Math.floor(clamped / 60)).padStart(2, '0');
  const mm = String(clamped % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function formatEntryTimeLabel(entry: Pick<CalendarEntry, 'isAllDay' | 'startMinute' | 'endMinute'>): string {
  if (entry.isAllDay) {
    return 'Todo el día';
  }
  return `${formatMinuteLabel(entry.startMinute ?? 0)} – ${formatMinuteLabel(entry.endMinute ?? 1440)}`;
}

export function formatLongDateEs(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const utcDay = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const weekday = WEEKDAY_FULL_LABELS[(utcDay + 6) % 7];
  const monthName = MONTH_NAMES_ES[m - 1] ?? '';
  return `${weekday} ${d} de ${monthName} de ${y}`;
}

export function entriesForDay(isoDate: string, entries: readonly CalendarEntry[]): CalendarEntry[] {
  return entries
    .filter((entry) => entry.startsOn <= isoDate && entry.endsOn >= isoDate)
    .sort((a, b) => {
      if (a.isAllDay !== b.isAllDay) {
        return a.isAllDay ? -1 : 1;
      }
      const startDiff = (a.startMinute ?? 0) - (b.startMinute ?? 0);
      if (startDiff !== 0) {
        return startDiff;
      }
      return a.title.localeCompare(b.title, 'es');
    });
}

export function toCalendarEntries(
  events: readonly ScheduleEvent[],
  proposedItems: readonly ProposedCalendarItem[],
  orderedDirectiveIds: readonly number[],
  showProposed: boolean,
): CalendarEntry[] {
  const result: CalendarEntry[] = events
    .filter((e) => e.status !== 'CANCELLED')
    .map((event) => ({
      kind: 'event',
      key: `ev-${event.id}`,
      eventId: event.id,
      workPlanItemId: event.workPlanItemId,
      directiveId: event.directiveId,
      directiveName: event.directiveName,
      toneIndex: directiveToneIndex(event.directiveId, orderedDirectiveIds),
      title: event.title,
      startsOn: event.startsOn,
      endsOn: event.endsOn,
      isAllDay: event.isAllDay,
      startMinute: event.startMinute,
      endMinute: event.endMinute,
      spaceId: event.spaceId,
      spaceName: event.spaceName,
      externalLocation: event.externalLocation,
      status: event.status,
      hasWarnings: event.hasWarnings,
      isProposed: false,
      eventRef: event,
      proposedRef: null,
    }));

  if (showProposed) {
    for (const item of proposedItems) {
      result.push({
        kind: 'proposed',
        key: `prop-${item.itemId}`,
        eventId: null,
        workPlanItemId: item.itemId,
        directiveId: item.directiveId,
        directiveName: item.directiveName,
        toneIndex: directiveToneIndex(item.directiveId, orderedDirectiveIds),
        title: item.title,
        startsOn: item.startsOn,
        endsOn: item.endsOn,
        isAllDay: item.isAllDay,
        startMinute: item.startMinute,
        endMinute: item.endMinute,
        spaceId: item.preferredSpaceId,
        spaceName: item.preferredSpaceName,
        externalLocation: null,
        status: 'PROPOSED_ITEM',
        hasWarnings: false,
        isProposed: true,
        eventRef: null,
        proposedRef: item,
      });
    }
  }

  return result;
}

function buildMonthCellDates(year: number, monthIndex: number): { isoDate: string; dayOfMonth: number; inMonth: boolean }[][] {
  const firstIso = `${year}-${String(monthIndex + 1).padStart(2, '0')}-01`;
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const lastIso = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(daysInMonth).padStart(2, '0')}`;
  const gridStart = mondayOfWeekIso(firstIso);
  const gridEnd = addDaysIso(mondayOfWeekIso(lastIso), 6);

  const totalDays = dayIndexOfIso(gridEnd) - dayIndexOfIso(gridStart) + 1;
  const weekCount = Math.ceil(totalDays / 7);
  const weeks: { isoDate: string; dayOfMonth: number; inMonth: boolean }[][] = [];

  for (let w = 0; w < weekCount; w++) {
    const row: { isoDate: string; dayOfMonth: number; inMonth: boolean }[] = [];
    for (let c = 0; c < 7; c++) {
      const isoDate = addDaysIso(gridStart, w * 7 + c);
      const [, m, d] = isoDate.split('-').map(Number);
      row.push({
        isoDate,
        dayOfMonth: d,
        inMonth: m === monthIndex + 1,
      });
    }
    weeks.push(row);
  }
  return weeks;
}

/** Builds all 12 month cards for the Google Calendar style Year View. */
export function buildYearGrid(year: number, entries: readonly CalendarEntry[]): YearMonthCard[] {
  const months: YearMonthCard[] = [];

  for (let m = 0; m < 12; m++) {
    const rawWeeks = buildMonthCellDates(year, m);
    const seenKeys = new Set<string>();
    const weeks: MonthDayCell[][] = rawWeeks.map((week) =>
      week.map((day) => {
        const dayEntries = day.inMonth ? entriesForDay(day.isoDate, entries) : [];
        if (day.inMonth) {
          dayEntries.forEach((e) => seenKeys.add(e.key));
        }
        const uniqueTones = [...new Set(dayEntries.map((e) => e.toneIndex))].slice(0, 4);
        return {
          isoDate: day.isoDate,
          dayOfMonth: day.dayOfMonth,
          inMonth: day.inMonth,
          entries: dayEntries,
          toneDots: uniqueTones,
          hasWarnings: dayEntries.some((e) => e.hasWarnings),
          hasMultiDay: dayEntries.some((e) => e.endsOn > e.startsOn),
        };
      }),
    );

    months.push({
      year,
      monthIndex: m,
      title: MONTH_NAMES_ES[m],
      weeks,
      totalEntriesCount: seenKeys.size,
    });
  }

  return months;
}

/**
 * Deterministic multi-day horizontal lane packing identical in spirit to Google Calendar,
 * emitting exact overflow counts (+N más) per day cell so zero activities are ever truncated.
 */
export function buildMonthWeekRows(
  year: number,
  monthIndex: number,
  entries: readonly CalendarEntry[],
  maxVisibleLanes = 4,
): MonthWeekRow[] {
  const rawWeeks = buildMonthCellDates(year, monthIndex);

  return rawWeeks.map((rawWeek) => {
    const weekStart = rawWeek[0].isoDate;
    const weekEnd = rawWeek[6].isoDate;
    const days: MonthDayCell[] = rawWeek.map((day) => {
      const dayEntries = entriesForDay(day.isoDate, entries);
      return {
        isoDate: day.isoDate,
        dayOfMonth: day.dayOfMonth,
        inMonth: day.inMonth,
        entries: dayEntries,
        toneDots: [...new Set(dayEntries.map((e) => e.toneIndex))],
        hasWarnings: dayEntries.some((e) => e.hasWarnings),
        hasMultiDay: dayEntries.some((e) => e.endsOn > e.startsOn),
      };
    });

    const overlapping = entries
      .filter((e) => e.startsOn <= weekEnd && e.endsOn >= weekStart)
      .map((entry) => {
        const clampedStart = entry.startsOn < weekStart ? weekStart : entry.startsOn;
        const clampedEnd = entry.endsOn > weekEnd ? weekEnd : entry.endsOn;
        const startCol = dayIndexOfIso(clampedStart) - dayIndexOfIso(weekStart);
        const endCol = dayIndexOfIso(clampedEnd) - dayIndexOfIso(weekStart);
        return {
          entry,
          startCol,
          endCol,
          span: endCol - startCol + 1,
          isStart: entry.startsOn >= weekStart,
          isEnd: entry.endsOn <= weekEnd,
        };
      })
      .sort((a, b) => {
        if (a.startCol !== b.startCol) {
          return a.startCol - b.startCol;
        }
        if (a.span !== b.span) {
          return b.span - a.span;
        }
        if (a.entry.isAllDay !== b.entry.isAllDay) {
          return a.entry.isAllDay ? -1 : 1;
        }
        return (a.entry.startMinute ?? 0) - (b.entry.startMinute ?? 0);
      });

    const occupied: boolean[][] = [];
    const visibleBars: MonthBarSegment[] = [];
    const hiddenCountByCol = new Array<number>(7).fill(0);

    for (const seg of overlapping) {
      let lane = 0;
      while (true) {
        if (!occupied[lane]) {
          occupied[lane] = new Array<boolean>(7).fill(false);
        }
        let free = true;
        for (let c = seg.startCol; c <= seg.endCol; c++) {
          if (occupied[lane][c]) {
            free = false;
            break;
          }
        }
        if (free) {
          for (let c = seg.startCol; c <= seg.endCol; c++) {
            occupied[lane][c] = true;
          }
          break;
        }
        lane++;
      }

      if (lane < maxVisibleLanes) {
        visibleBars.push({
          entry: seg.entry,
          startCol: seg.startCol,
          span: seg.span,
          lane,
          isStart: seg.isStart,
          isEnd: seg.isEnd,
        });
      } else {
        for (let c = seg.startCol; c <= seg.endCol; c++) {
          hiddenCountByCol[c]++;
        }
      }
    }

    const laneCount = Math.min(maxVisibleLanes, occupied.length);
    return { days, visibleBars, hiddenCountByCol, laneCount };
  });
}

/** Sweep-line side-by-side column packing for simultaneous timed events in Week & Day views. */
export function buildDayColumnLayout(isoDate: string, entries: readonly CalendarEntry[]): DayColumnLayout {
  const [y, m, d] = isoDate.split('-').map(Number);
  const utcDay = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const weekdayLabel = WEEKDAY_FULL_LABELS[(utcDay + 6) % 7];

  const dayEntries = entriesForDay(isoDate, entries);
  const allDayEntries = dayEntries.filter((e) => e.isAllDay || e.startsOn !== e.endsOn);
  const timedEntries = dayEntries
    .filter((e) => !e.isAllDay && e.startsOn === e.endsOn)
    .sort(
      (a, b) =>
        (a.startMinute ?? 0) - (b.startMinute ?? 0) ||
        (b.endMinute ?? 1440) - (a.endMinute ?? 1440),
    );

  // Connected overlap clusters so side-by-side columns never bleed across non-overlapping clusters.
  const clusters: CalendarEntry[][] = [];
  let currentCluster: CalendarEntry[] = [];
  let clusterEnd = -1;

  for (const entry of timedEntries) {
    const start = entry.startMinute ?? 0;
    const end = entry.endMinute ?? 1440;
    if (currentCluster.length === 0 || start < clusterEnd) {
      currentCluster.push(entry);
      clusterEnd = Math.max(clusterEnd, end);
    } else {
      clusters.push(currentCluster);
      currentCluster = [entry];
      clusterEnd = end;
    }
  }
  if (currentCluster.length > 0) {
    clusters.push(currentCluster);
  }

  const timedPlacements: TimedEventPlacement[] = [];
  for (const cluster of clusters) {
    const colEnds: number[] = [];
    const assigned: { entry: CalendarEntry; col: number }[] = [];

    for (const entry of cluster) {
      const start = entry.startMinute ?? 0;
      const end = Math.max(start + 15, entry.endMinute ?? 1440);
      let col = colEnds.findIndex((endMin) => endMin <= start);
      if (col === -1) {
        col = colEnds.length;
        colEnds.push(end);
      } else {
        colEnds[col] = end;
      }
      assigned.push({ entry, col });
    }

    const totalCols = colEnds.length;
    for (const item of assigned) {
      const startMin = item.entry.startMinute ?? 0;
      const endMin = Math.max(startMin + 30, item.entry.endMinute ?? 1440);
      timedPlacements.push({
        entry: item.entry,
        topPct: (startMin / 1440) * 100,
        heightPct: Math.max(((endMin - startMin) / 1440) * 100, 2.5),
        leftPct: (item.col / totalCols) * 100,
        widthPct: 100 / totalCols,
        startLabel: formatMinuteLabel(startMin),
        endLabel: formatMinuteLabel(item.entry.endMinute ?? 1440),
      });
    }
  }

  return {
    isoDate,
    weekdayLabel,
    dayNumber: d,
    allDayEntries,
    timedPlacements,
  };
}

export function buildWeekColumns(anchorDateIso: string, entries: readonly CalendarEntry[]): DayColumnLayout[] {
  const start = mondayOfWeekIso(anchorDateIso);
  return Array.from({ length: 7 }, (_, i) => buildDayColumnLayout(addDaysIso(start, i), entries));
}
