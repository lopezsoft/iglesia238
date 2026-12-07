import { DomainError } from '../../../core/errors/domain-error';
import { SearchableSelectOption } from '../../../shared/ui/searchable-select.component';
import {
  CATEGORY_LABELS,
  ConflictFinding,
  DELIVERY_CHANNEL_LABELS,
  RECURRENCE_LABELS,
  RecurrencePattern,
  SCOPE_LABELS,
  ScheduleEventCategory,
  ScheduleEventScope,
  ScheduleEventStatus,
  WorkPlanDeliveryChannel,
} from './planning.models';

export const CATEGORY_OPTIONS: readonly SearchableSelectOption<ScheduleEventCategory>[] = (
  Object.keys(CATEGORY_LABELS) as ScheduleEventCategory[]
).map((value) => ({ value, label: CATEGORY_LABELS[value] }));

export const SCOPE_OPTIONS: readonly SearchableSelectOption<ScheduleEventScope>[] = (
  Object.keys(SCOPE_LABELS) as ScheduleEventScope[]
).map((value) => ({ value, label: SCOPE_LABELS[value] }));

export const RECURRENCE_OPTIONS: readonly SearchableSelectOption<RecurrencePattern>[] = (
  Object.keys(RECURRENCE_LABELS) as RecurrencePattern[]
).map((value) => ({ value, label: RECURRENCE_LABELS[value] }));

export const DELIVERY_CHANNEL_OPTIONS: readonly SearchableSelectOption<WorkPlanDeliveryChannel>[] = (
  Object.keys(DELIVERY_CHANNEL_LABELS) as WorkPlanDeliveryChannel[]
).map((value) => ({ value, label: DELIVERY_CHANNEL_LABELS[value] }));

export const EDITABLE_EVENT_STATUS_OPTIONS: readonly SearchableSelectOption<
  Exclude<ScheduleEventStatus, 'CANCELLED'>
>[] = [
  { value: 'CONFIRMED', label: 'Confirmado' },
  { value: 'TENTATIVE', label: 'Tentativo' },
  { value: 'RESCHEDULED', label: 'Reprogramado' },
  { value: 'COMPLETED', label: 'Realizado' },
];

export function minuteToTimeString(minute: number | null | undefined, fallback: string): string {
  if (minute === null || minute === undefined || !Number.isFinite(minute)) {
    return fallback;
  }
  const clamped = Math.max(0, Math.min(1439, Math.trunc(minute)));
  const hh = String(Math.floor(clamped / 60)).padStart(2, '0');
  const mm = String(clamped % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function timeStringToMinute(timeStr: string, fallback: number): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec(timeStr.trim());
  if (!match) {
    return fallback;
  }
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    return fallback;
  }
  return hh * 60 + mm;
}

export function nullableText(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? '';
  return trimmed.length > 0 ? trimmed : null;
}

export function extractConflictWarnings(error: unknown): readonly ConflictFinding[] {
  if (!(error instanceof DomainError) || error.code !== 'WARNING_CONFIRMATION_REQUIRED') {
    return [];
  }
  const raw = error.details?.['warnings'];
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw.filter((item): item is ConflictFinding => typeof item === 'object' && item !== null && 'message' in item);
}
