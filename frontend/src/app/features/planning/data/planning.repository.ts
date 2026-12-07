import { Observable } from 'rxjs';
import {
  AnnualSchedule,
  AnnualScheduleStatus,
  BatchItemsResult,
  CheckConflictsResult,
  CongregationSpace,
  CopyScheduleResult,
  DirectiveWorkPlanDetail,
  DirectiveWorkPlanSummary,
  ImportItemsResult,
  MoveScheduleEventInput,
  PlanningOverview,
  RecordDecisionsResult,
  RecurrencePattern,
  ReviewQueuePlan,
  SaveScheduleEventInput,
  SaveWorkPlanItemInput,
  ScheduleEvent,
  ScheduleEventDetail,
  ScheduleEventScope,
  WorkPlanDeliveryChannel,
  WorkPlanItem,
} from './planning.models';

export abstract class PlanningRepository {
  abstract getOverview(year?: number): Observable<PlanningOverview>;
  abstract checkConflicts(input: {
    readonly year: number;
    readonly excludeEventId?: number | null;
    readonly directiveId: number;
    readonly title: string;
    readonly scope: ScheduleEventScope;
    readonly startsOn: string;
    readonly endsOn: string;
    readonly isAllDay: boolean;
    readonly startMinute: number | null;
    readonly endMinute: number | null;
    readonly spaceId: number | null;
    readonly responsibleMemberId: number | null;
    readonly recurrence?: RecurrencePattern;
    readonly recurrenceCount?: number;
  }): Observable<CheckConflictsResult>;
  abstract getEventDetail(eventId: number): Observable<ScheduleEventDetail>;
  abstract createEvent(input: SaveScheduleEventInput): Observable<readonly ScheduleEvent[]>;
  abstract updateEvent(eventId: number, input: SaveScheduleEventInput): Observable<ScheduleEvent>;
  abstract moveEvent(eventId: number, input: MoveScheduleEventInput): Observable<ScheduleEvent>;
  abstract cancelEvent(eventId: number, reason: string): Observable<ScheduleEvent>;
  abstract copySchedule(sourceYear: number, targetYear: number): Observable<CopyScheduleResult>;
  abstract changeScheduleStatus(
    year: number,
    input: { readonly status: AnnualScheduleStatus; readonly approvalActaRef?: string | null; readonly notes?: string | null },
  ): Observable<AnnualSchedule>;

  abstract listWorkPlans(year: number): Observable<readonly DirectiveWorkPlanSummary[]>;
  abstract getWorkPlanDetail(workPlanId: number): Observable<DirectiveWorkPlanDetail>;
  abstract getReviewQueue(year: number): Observable<readonly ReviewQueuePlan[]>;
  abstract upsertWorkPlan(input: {
    readonly year: number;
    readonly directiveId: number;
    readonly directiveTermId?: number | null;
    readonly receivedOn?: string | null;
    readonly receivedChannel?: WorkPlanDeliveryChannel | null;
    readonly presenterLabel?: string | null;
    readonly objective?: string | null;
  }): Observable<DirectiveWorkPlanDetail>;
  abstract addWorkPlanItem(workPlanId: number, input: SaveWorkPlanItemInput): Observable<WorkPlanItem>;
  abstract addWorkPlanItemsBatch(
    workPlanId: number,
    items: readonly SaveWorkPlanItemInput[],
  ): Observable<BatchItemsResult>;
  abstract importWorkPlanCsv(workPlanId: number, csvText: string): Observable<ImportItemsResult>;
  abstract updateWorkPlanItem(
    workPlanId: number,
    itemId: number,
    input: SaveWorkPlanItemInput,
  ): Observable<WorkPlanItem>;
  abstract deleteWorkPlanItem(workPlanId: number, itemId: number): Observable<void>;
  abstract submitWorkPlan(workPlanId: number): Observable<DirectiveWorkPlanDetail>;
  abstract recordDecisions(
    workPlanId: number,
    input: {
      readonly actaReference?: string | null;
      readonly reviewSummary?: string | null;
      readonly scheduleImmediately?: boolean;
      readonly acknowledgeWarnings?: boolean;
      readonly conflictNote?: string | null;
      readonly decisions: readonly {
        readonly workPlanItemId: number;
        readonly decision: 'APPROVED' | 'ADJUSTMENT_REQUESTED' | 'REJECTED';
        readonly comment?: string | null;
      }[];
    },
  ): Observable<RecordDecisionsResult>;
  abstract scheduleApprovedItem(
    itemId: number,
    input: {
      readonly startsOn?: string;
      readonly endsOn?: string;
      readonly isAllDay?: boolean;
      readonly startMinute?: number | null;
      readonly endMinute?: number | null;
      readonly spaceId?: number | null;
      readonly responsibleMemberId?: number | null;
      readonly acknowledgeWarnings?: boolean;
      readonly conflictNote?: string | null;
    },
  ): Observable<ScheduleEvent>;

  abstract createSpace(input: {
    readonly name: string;
    readonly capacity?: number | null;
    readonly colorToken?: string;
    readonly isExclusive?: boolean;
    readonly isActive?: boolean;
  }): Observable<CongregationSpace>;
  abstract updateSpace(
    spaceId: number,
    input: {
      readonly name?: string;
      readonly capacity?: number | null;
      readonly colorToken?: string;
      readonly isExclusive?: boolean;
      readonly isActive?: boolean;
    },
  ): Observable<CongregationSpace>;

  abstract downloadAnnualPdf(year: number, directiveId?: number | null): Observable<Blob>;
  abstract downloadMonthlyPdf(year: number, month: number, directiveId?: number | null): Observable<Blob>;
  abstract downloadCsv(year: number, directiveId?: number | null): Observable<Blob>;
  abstract downloadIcs(year: number, directiveId?: number | null): Observable<Blob>;
  abstract downloadImportTemplateCsv(): Observable<Blob>;
}
