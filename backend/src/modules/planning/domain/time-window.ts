import { createHash } from 'node:crypto';
import { BusinessRuleException } from '../../../common/errors/domain.exception.js';
import { isIsoDate } from '../../../common/mappers/value-mappers.js';
import type { RecurrencePattern } from './planning.models.js';

export const MAX_RECURRENCE_OCCURRENCES = 12;
const MINUTES_PER_DAY = 1440;
const MS_PER_DAY = 86_400_000;

export interface TimeWindowInput {
  readonly startsOn: string;
  readonly endsOn: string;
  readonly isAllDay: boolean;
  readonly startMinute: number | null;
  readonly endMinute: number | null;
}

export interface NormalizedTimeWindow {
  readonly startsOn: string;
  readonly endsOn: string;
  readonly isAllDay: boolean;
  readonly startMinute: number | null;
  readonly endMinute: number | null;
}

export interface DateOccurrence {
  readonly startsOn: string;
  readonly endsOn: string;
}

const RECURRENCE_MONTH_STEP: Readonly<Record<RecurrencePattern, number>> = {
  NONE: 0,
  MONTHLY: 1,
  BIMONTHLY: 2,
  QUARTERLY: 3,
};

/** Day index since Unix epoch for pure YYYY-MM-DD civil arithmetic without timezone shifts. */
export function dayIndexOf(isoDate: string): number {
  const [year, month, day] = isoDate.split('-').map(Number);
  return Math.floor(Date.UTC(year, month - 1, day) / MS_PER_DAY);
}

export function isoDateFromDayIndex(dayIndex: number): string {
  return new Date(dayIndex * MS_PER_DAY).toISOString().slice(0, 10);
}

/** Validates calendar dates and daily minute bounds, returning normalized fields. */
export function normalizeAndAssertTimeWindow(
  input: TimeWindowInput,
): NormalizedTimeWindow {
  if (!isIsoDate(input.startsOn) || !isIsoDate(input.endsOn)) {
    throw new BusinessRuleException(
      'Las fechas de inicio y fin deben tener formato válido AAAA-MM-DD.',
      'INVALID_TIME_WINDOW',
    );
  }
  if (input.endsOn < input.startsOn) {
    throw new BusinessRuleException(
      'La fecha final no puede ser anterior a la fecha inicial.',
      'INVALID_TIME_WINDOW',
    );
  }
  if (input.isAllDay) {
    return {
      startsOn: input.startsOn,
      endsOn: input.endsOn,
      isAllDay: true,
      startMinute: null,
      endMinute: null,
    };
  }
  const startMinute = input.startMinute;
  const endMinute = input.endMinute;
  if (
    startMinute === null ||
    endMinute === null ||
    !Number.isInteger(startMinute) ||
    !Number.isInteger(endMinute) ||
    startMinute < 0 ||
    startMinute > MINUTES_PER_DAY - 1 ||
    endMinute < 1 ||
    endMinute > MINUTES_PER_DAY
  ) {
    throw new BusinessRuleException(
      'Los eventos con horario específico deben indicar hora inicial (00:00–23:59) y final (00:01–24:00).',
      'INVALID_TIME_WINDOW',
    );
  }
  if (input.startsOn === input.endsOn && endMinute <= startMinute) {
    throw new BusinessRuleException(
      'La hora de finalización debe ser posterior a la hora de inicio en un mismo día.',
      'INVALID_TIME_WINDOW',
    );
  }
  return {
    startsOn: input.startsOn,
    endsOn: input.endsOn,
    isAllDay: false,
    startMinute,
    endMinute,
  };
}

/**
 * Exact overlap detection for single-day, all-day and multi-day spans in civil Colombia time.
 * Adjacent intervals (e.g. 10:00–12:00 and 12:00–14:00) do not overlap.
 */
export function windowsOverlap(
  left: TimeWindowInput,
  right: TimeWindowInput,
): boolean {
  if (left.startsOn > right.endsOn || left.endsOn < right.startsOn) {
    return false;
  }
  if (left.isAllDay || right.isAllDay) {
    return true;
  }
  const leftStart = dayIndexOf(left.startsOn) * MINUTES_PER_DAY + (left.startMinute ?? 0);
  const leftEnd =
    dayIndexOf(left.endsOn) * MINUTES_PER_DAY +
    (left.endMinute ?? MINUTES_PER_DAY);
  const rightStart =
    dayIndexOf(right.startsOn) * MINUTES_PER_DAY + (right.startMinute ?? 0);
  const rightEnd =
    dayIndexOf(right.endsOn) * MINUTES_PER_DAY +
    (right.endMinute ?? MINUTES_PER_DAY);
  return leftStart < rightEnd && leftEnd > rightStart;
}

export function formatMinute(minute: number): string {
  const safe = Math.max(0, Math.min(MINUTES_PER_DAY, Math.trunc(minute)));
  const hours = String(Math.floor(safe / 60)).padStart(2, '0');
  const mins = String(safe % 60).padStart(2, '0');
  return `${hours}:${mins}`;
}

export function formatTimeRange(window: TimeWindowInput): string {
  if (window.isAllDay) {
    return 'Todo el día';
  }
  const start =
    window.startMinute !== null ? formatMinute(window.startMinute) : '00:00';
  const end =
    window.endMinute !== null ? formatMinute(window.endMinute) : '24:00';
  return `${start} – ${end}`;
}

export function computeDedupFingerprint(params: {
  readonly directiveId: number;
  readonly normalizedTitle: string;
  readonly startsOn: string;
  readonly endsOn: string;
  readonly isAllDay: boolean;
  readonly startMinute: number | null;
  readonly endMinute: number | null;
}): string {
  const timeKey = params.isAllDay
    ? 'ALL'
    : `${params.startMinute ?? 0}-${params.endMinute ?? MINUTES_PER_DAY}`;
  const raw = `${params.directiveId}|${params.normalizedTitle}|${params.startsOn}|${params.endsOn}|${timeKey}`;
  return createHash('sha256').update(raw, 'utf8').digest('hex');
}

function addMonthsClamped(isoDate: string, months: number): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  const totalMonths = year * 12 + (month - 1) + months;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonthIndex = ((totalMonths % 12) + 12) % 12;
  const daysInMonth = new Date(
    Date.UTC(targetYear, targetMonthIndex + 1, 0),
  ).getUTCDate();
  const safeDay = Math.min(day, daysInMonth);
  return new Date(Date.UTC(targetYear, targetMonthIndex, safeDay))
    .toISOString()
    .slice(0, 10);
}

/** Generates 1..MAX_RECURRENCE_OCCURRENCES occurrences bounded to `targetYear`. */
export function generateRecurrenceOccurrences(
  startsOn: string,
  endsOn: string,
  pattern: RecurrencePattern,
  count: number,
  targetYear: number,
): DateOccurrence[] {
  const spanDays = dayIndexOf(endsOn) - dayIndexOf(startsOn);
  if (pattern === 'NONE' || count <= 1) {
    return [{ startsOn, endsOn }];
  }
  const safeCount = Math.min(Math.max(1, Math.trunc(count)), MAX_RECURRENCE_OCCURRENCES);
  const step = RECURRENCE_MONTH_STEP[pattern];
  const occurrences: DateOccurrence[] = [];

  for (let i = 0; i < safeCount; i++) {
    const nextStart = i === 0 ? startsOn : addMonthsClamped(startsOn, step * i);
    const nextEnd = isoDateFromDayIndex(dayIndexOf(nextStart) + spanDays);
    if (Number(nextStart.slice(0, 4)) !== targetYear) {
      throw new BusinessRuleException(
        `La ocurrencia #${i + 1} (${nextStart}) se sale del año del cronograma ${targetYear}. Reduce la cantidad de repeticiones.`,
        'RECURRENCE_EXCEEDS_YEAR',
      );
    }
    occurrences.push({ startsOn: nextStart, endsOn: nextEnd });
  }
  return occurrences;
}

/** Shifts YYYY-MM-DD to another calendar year, clamping Feb 29 to Feb 28 when needed. */
export function shiftIsoDateToYear(isoDate: string, targetYear: number): string {
  const [, month, day] = isoDate.split('-').map(Number);
  const maxDay = new Date(Date.UTC(targetYear, month, 0)).getUTCDate();
  const safeDay = Math.min(day, maxDay);
  return `${targetYear}-${String(month).padStart(2, '0')}-${String(safeDay).padStart(2, '0')}`;
}
