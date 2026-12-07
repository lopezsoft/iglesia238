import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { apiUrl } from '../../../core/http/api-url';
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
  ReviewQueuePlan,
  SaveScheduleEventInput,
  SaveWorkPlanItemInput,
  ScheduleEvent,
  ScheduleEventDetail,
  WorkPlanDeliveryChannel,
  WorkPlanItem,
} from './planning.models';
import { PlanningRepository } from './planning.repository';

@Injectable()
export class HttpPlanningRepository extends PlanningRepository {
  private readonly http = inject(HttpClient);

  getOverview(year?: number): Observable<PlanningOverview> {
    let params = new HttpParams();
    if (year !== undefined) {
      params = params.set('year', String(year));
    }
    return this.http.get<PlanningOverview>(apiUrl('/planning/overview'), { params });
  }

  checkConflicts(
    input: Parameters<PlanningRepository['checkConflicts']>[0],
  ): Observable<CheckConflictsResult> {
    return this.http.post<CheckConflictsResult>(apiUrl('/planning/events/check-conflicts'), input);
  }

  getEventDetail(eventId: number): Observable<ScheduleEventDetail> {
    return this.http.get<ScheduleEventDetail>(apiUrl(`/planning/events/${eventId}`));
  }

  createEvent(input: SaveScheduleEventInput): Observable<readonly ScheduleEvent[]> {
    return this.http.post<readonly ScheduleEvent[]>(apiUrl('/planning/events'), input);
  }

  updateEvent(eventId: number, input: SaveScheduleEventInput): Observable<ScheduleEvent> {
    return this.http.put<ScheduleEvent>(apiUrl(`/planning/events/${eventId}`), input);
  }

  moveEvent(eventId: number, input: MoveScheduleEventInput): Observable<ScheduleEvent> {
    return this.http.patch<ScheduleEvent>(apiUrl(`/planning/events/${eventId}/move`), input);
  }

  cancelEvent(eventId: number, reason: string): Observable<ScheduleEvent> {
    return this.http.post<ScheduleEvent>(apiUrl(`/planning/events/${eventId}/cancel`), { reason });
  }

  copySchedule(sourceYear: number, targetYear: number): Observable<CopyScheduleResult> {
    return this.http.post<CopyScheduleResult>(apiUrl('/planning/schedules/copy'), {
      sourceYear,
      targetYear,
    });
  }

  changeScheduleStatus(
    year: number,
    input: { readonly status: AnnualScheduleStatus; readonly approvalActaRef?: string | null; readonly notes?: string | null },
  ): Observable<AnnualSchedule> {
    return this.http.patch<AnnualSchedule>(apiUrl(`/planning/schedules/${year}/status`), input);
  }

  listWorkPlans(year: number): Observable<readonly DirectiveWorkPlanSummary[]> {
    return this.http.get<readonly DirectiveWorkPlanSummary[]>(apiUrl('/planning/work-plans'), {
      params: new HttpParams().set('year', String(year)),
    });
  }

  getWorkPlanDetail(workPlanId: number): Observable<DirectiveWorkPlanDetail> {
    return this.http.get<DirectiveWorkPlanDetail>(apiUrl(`/planning/work-plans/${workPlanId}`));
  }

  getReviewQueue(year: number): Observable<readonly ReviewQueuePlan[]> {
    return this.http.get<readonly ReviewQueuePlan[]>(apiUrl('/planning/work-plans/review-queue'), {
      params: new HttpParams().set('year', String(year)),
    });
  }

  upsertWorkPlan(input: {
    readonly year: number;
    readonly directiveId: number;
    readonly directiveTermId?: number | null;
    readonly receivedOn?: string | null;
    readonly receivedChannel?: WorkPlanDeliveryChannel | null;
    readonly presenterLabel?: string | null;
    readonly objective?: string | null;
  }): Observable<DirectiveWorkPlanDetail> {
    return this.http.post<DirectiveWorkPlanDetail>(apiUrl('/planning/work-plans'), input);
  }

  addWorkPlanItem(workPlanId: number, input: SaveWorkPlanItemInput): Observable<WorkPlanItem> {
    return this.http.post<WorkPlanItem>(apiUrl(`/planning/work-plans/${workPlanId}/items`), input);
  }

  addWorkPlanItemsBatch(
    workPlanId: number,
    items: readonly SaveWorkPlanItemInput[],
  ): Observable<BatchItemsResult> {
    return this.http.post<BatchItemsResult>(apiUrl(`/planning/work-plans/${workPlanId}/items/batch`), {
      items,
    });
  }

  importWorkPlanCsv(workPlanId: number, csvText: string): Observable<ImportItemsResult> {
    return this.http.post<ImportItemsResult>(
      apiUrl(`/planning/work-plans/${workPlanId}/items/import`),
      { csvText },
    );
  }

  updateWorkPlanItem(
    workPlanId: number,
    itemId: number,
    input: SaveWorkPlanItemInput,
  ): Observable<WorkPlanItem> {
    return this.http.put<WorkPlanItem>(
      apiUrl(`/planning/work-plans/${workPlanId}/items/${itemId}`),
      input,
    );
  }

  deleteWorkPlanItem(workPlanId: number, itemId: number): Observable<void> {
    return this.http.delete<void>(apiUrl(`/planning/work-plans/${workPlanId}/items/${itemId}`));
  }

  submitWorkPlan(workPlanId: number): Observable<DirectiveWorkPlanDetail> {
    return this.http.post<DirectiveWorkPlanDetail>(apiUrl(`/planning/work-plans/${workPlanId}/submit`), {});
  }

  recordDecisions(
    workPlanId: number,
    input: Parameters<PlanningRepository['recordDecisions']>[1],
  ): Observable<RecordDecisionsResult> {
    return this.http.post<RecordDecisionsResult>(
      apiUrl(`/planning/work-plans/${workPlanId}/decisions`),
      input,
    );
  }

  scheduleApprovedItem(
    itemId: number,
    input: Parameters<PlanningRepository['scheduleApprovedItem']>[1],
  ): Observable<ScheduleEvent> {
    return this.http.post<ScheduleEvent>(
      apiUrl(`/planning/work-plans/items/${itemId}/schedule`),
      input,
    );
  }

  createSpace(input: Parameters<PlanningRepository['createSpace']>[0]): Observable<CongregationSpace> {
    return this.http.post<CongregationSpace>(apiUrl('/planning/spaces'), input);
  }

  updateSpace(
    spaceId: number,
    input: Parameters<PlanningRepository['updateSpace']>[1],
  ): Observable<CongregationSpace> {
    return this.http.put<CongregationSpace>(apiUrl(`/planning/spaces/${spaceId}`), input);
  }

  downloadAnnualPdf(year: number, directiveId?: number | null): Observable<Blob> {
    return this.http.get(apiUrl('/planning/events/annual.pdf'), {
      params: this.exportParams(year, undefined, directiveId),
      responseType: 'blob',
    });
  }

  downloadMonthlyPdf(year: number, month: number, directiveId?: number | null): Observable<Blob> {
    return this.http.get(apiUrl('/planning/events/monthly.pdf'), {
      params: this.exportParams(year, month, directiveId),
      responseType: 'blob',
    });
  }

  downloadCsv(year: number, directiveId?: number | null): Observable<Blob> {
    return this.http.get(apiUrl('/planning/events/schedule.csv'), {
      params: this.exportParams(year, undefined, directiveId),
      responseType: 'blob',
    });
  }

  downloadIcs(year: number, directiveId?: number | null): Observable<Blob> {
    return this.http.get(apiUrl('/planning/events/calendar.ics'), {
      params: this.exportParams(year, undefined, directiveId),
      responseType: 'blob',
    });
  }

  downloadImportTemplateCsv(): Observable<Blob> {
    return this.http.get(apiUrl('/planning/work-plans/import-template.csv'), {
      responseType: 'blob',
    });
  }

  private exportParams(year: number, month?: number, directiveId?: number | null): HttpParams {
    let params = new HttpParams().set('year', String(year));
    if (month !== undefined) {
      params = params.set('month', String(month));
    }
    if (directiveId !== undefined && directiveId !== null) {
      params = params.set('directiveId', String(directiveId));
    }
    return params;
  }
}
