import type { Transaction } from '../../../../common/persistence/transaction.js';
import type { TenantScope } from '../../../../common/tenancy/tenant-scope.js';
import type {
  AnnualScheduleData,
  AnnualScheduleStatusValue,
  CongregationSpaceData,
  DirectiveWorkPlanDetail,
  DirectiveWorkPlanSummary,
  ProposedCalendarItem,
  ScheduleDecisionLogData,
  ScheduleEventCategoryValue,
  ScheduleEventData,
  ScheduleEventRevisionData,
  ScheduleEventScopeValue,
  ScheduleEventStatusValue,
  WorkPlanDeliveryChannelValue,
  WorkPlanItemData,
  WorkPlanItemStatusValue,
  WorkPlanStatusValue,
} from '../../domain/planning.models.js';

export const PLANNING_READER = Symbol('PLANNING_READER');
export const PLANNING_WRITER = Symbol('PLANNING_WRITER');

export interface ListEventsFilter {
  readonly year: number;
  readonly from?: string;
  readonly to?: string;
  readonly directiveId?: number;
  readonly spaceId?: number;
  readonly status?: ScheduleEventStatusValue;
  readonly includeCancelled?: boolean;
}

export interface CreateWorkPlanItemRecord {
  readonly title: string;
  readonly description: string | null;
  readonly category: ScheduleEventCategoryValue;
  readonly scope: ScheduleEventScopeValue;
  readonly proposedStartsOn: string;
  readonly proposedEndsOn: string;
  readonly isAllDay: boolean;
  readonly startMinute: number | null;
  readonly endMinute: number | null;
  readonly preferredSpaceId: number | null;
  readonly estimatedBudget: number | null;
  readonly budgetLineId: number | null;
  readonly displayOrder: number;
}

export type UpdateWorkPlanItemRecord = Partial<CreateWorkPlanItemRecord>;

export interface CreateScheduleEventRecord {
  readonly annualScheduleId: number;
  readonly directiveId: number;
  readonly workPlanItemId: number | null;
  readonly seriesGroupId: string | null;
  readonly title: string;
  readonly normalizedTitle: string;
  readonly description: string | null;
  readonly category: ScheduleEventCategoryValue;
  readonly scope: ScheduleEventScopeValue;
  readonly startsOn: string;
  readonly endsOn: string;
  readonly isAllDay: boolean;
  readonly startMinute: number | null;
  readonly endMinute: number | null;
  readonly spaceId: number | null;
  readonly externalLocation: string | null;
  readonly responsibleMemberId: number | null;
  readonly budgetLineId: number | null;
  readonly status: ScheduleEventStatusValue;
  readonly hasWarnings: boolean;
  readonly warningsAcknowledged: boolean;
  readonly conflictNote: string | null;
  readonly dedupFingerprint: string;
  readonly createdById: number | null;
}

export interface UpdateScheduleEventRecord {
  readonly directiveId?: number;
  readonly title?: string;
  readonly normalizedTitle?: string;
  readonly description?: string | null;
  readonly category?: ScheduleEventCategoryValue;
  readonly scope?: ScheduleEventScopeValue;
  readonly startsOn?: string;
  readonly endsOn?: string;
  readonly isAllDay?: boolean;
  readonly startMinute?: number | null;
  readonly endMinute?: number | null;
  readonly spaceId?: number | null;
  readonly externalLocation?: string | null;
  readonly responsibleMemberId?: number | null;
  readonly budgetLineId?: number | null;
  readonly status?: ScheduleEventStatusValue;
  readonly activeKey?: boolean | null;
  readonly hasWarnings?: boolean;
  readonly warningsAcknowledged?: boolean;
  readonly conflictNote?: string | null;
  readonly dedupFingerprint?: string;
}

export interface CreateEventRevisionRecord {
  readonly scheduleEventId: number;
  readonly revisionNumber: number;
  readonly previousStartsOn: string;
  readonly previousEndsOn: string;
  readonly previousStartMinute: number | null;
  readonly previousEndMinute: number | null;
  readonly previousSpaceId: number | null;
  readonly newStartsOn: string;
  readonly newEndsOn: string;
  readonly newStartMinute: number | null;
  readonly newEndMinute: number | null;
  readonly newSpaceId: number | null;
  readonly reason: string;
  readonly changedById: number | null;
}

/** Puerto de solo lectura para vistas del calendario, bandeja de Junta y exportadores. */
export interface PlanningReader {
  listAvailableYears(scope: TenantScope): Promise<number[]>;
  findScheduleByYear(
    scope: TenantScope,
    year: number,
    tx?: Transaction,
  ): Promise<AnnualScheduleData | null>;
  findScheduleById(
    scope: TenantScope,
    scheduleId: number,
    tx?: Transaction,
  ): Promise<AnnualScheduleData | null>;
  listSpaces(
    scope: TenantScope,
    tx?: Transaction,
  ): Promise<CongregationSpaceData[]>;
  findSpaceById(
    scope: TenantScope,
    spaceId: number,
    tx?: Transaction,
  ): Promise<CongregationSpaceData | null>;
  findSpaceByName(
    scope: TenantScope,
    name: string,
    excludeId?: number,
    tx?: Transaction,
  ): Promise<CongregationSpaceData | null>;
  listWorkPlanSummariesByYear(
    scope: TenantScope,
    year: number,
    tx?: Transaction,
  ): Promise<DirectiveWorkPlanSummary[]>;
  findWorkPlanById(
    scope: TenantScope,
    workPlanId: number,
    tx?: Transaction,
  ): Promise<DirectiveWorkPlanDetail | null>;
  findWorkPlanByScheduleAndDirective(
    scope: TenantScope,
    annualScheduleId: number,
    directiveId: number,
    tx?: Transaction,
  ): Promise<DirectiveWorkPlanDetail | null>;
  findWorkPlanItemById(
    scope: TenantScope,
    itemId: number,
    tx?: Transaction,
  ): Promise<{
    item: WorkPlanItemData;
    workPlan: DirectiveWorkPlanSummary;
  } | null>;
  listPendingPlanItemsByYear(
    scope: TenantScope,
    year: number,
    tx?: Transaction,
  ): Promise<ProposedCalendarItem[]>;
  listReviewQueuePlans(
    scope: TenantScope,
    year: number,
    tx?: Transaction,
  ): Promise<DirectiveWorkPlanDetail[]>;
  listEvents(
    scope: TenantScope,
    filters: ListEventsFilter,
    tx?: Transaction,
  ): Promise<ScheduleEventData[]>;
  findEventById(
    scope: TenantScope,
    eventId: number,
    tx?: Transaction,
  ): Promise<ScheduleEventData | null>;
  listEventRevisions(
    scope: TenantScope,
    eventId: number,
    tx?: Transaction,
  ): Promise<ScheduleEventRevisionData[]>;
}

/** Puerto transaccional de escritura para cronograma, espacios, planes y eventos. */
export interface PlanningWriter {
  ensureScheduleForYear(
    scope: TenantScope,
    year: number,
    tx: Transaction,
  ): Promise<AnnualScheduleData>;
  lockScheduleForUpdate(
    scope: TenantScope,
    scheduleId: number,
    tx: Transaction,
  ): Promise<AnnualScheduleData | null>;
  updateScheduleStatus(
    scope: TenantScope,
    scheduleId: number,
    input: {
      readonly status: AnnualScheduleStatusValue;
      readonly approvalActaRef?: string | null;
      readonly approvedAt?: Date | null;
      readonly approvedById?: number | null;
      readonly publishedAt?: Date | null;
      readonly closedAt?: Date | null;
      readonly notes?: string | null;
    },
    tx: Transaction,
  ): Promise<AnnualScheduleData | null>;
  createSpace(
    scope: TenantScope,
    input: {
      readonly name: string;
      readonly capacity: number | null;
      readonly colorToken: string;
      readonly isExclusive: boolean;
      readonly isActive: boolean;
    },
    tx: Transaction,
  ): Promise<CongregationSpaceData>;
  updateSpace(
    scope: TenantScope,
    spaceId: number,
    input: {
      readonly name?: string;
      readonly capacity?: number | null;
      readonly colorToken?: string;
      readonly isExclusive?: boolean;
      readonly isActive?: boolean;
    },
    tx: Transaction,
  ): Promise<CongregationSpaceData | null>;
  upsertWorkPlan(
    scope: TenantScope,
    input: {
      readonly annualScheduleId: number;
      readonly directiveId: number;
      readonly directiveTermId: number | null;
      readonly objective: string | null;
      readonly receivedOn: string | null;
      readonly receivedChannel: WorkPlanDeliveryChannelValue | null;
      readonly presenterLabel: string | null;
      readonly loadedById: number | null;
    },
    tx: Transaction,
  ): Promise<{ plan: DirectiveWorkPlanSummary; created: boolean }>;
  createWorkPlanItem(
    scope: TenantScope,
    workPlanId: number,
    input: CreateWorkPlanItemRecord,
    tx: Transaction,
  ): Promise<WorkPlanItemData>;
  updateWorkPlanItem(
    scope: TenantScope,
    itemId: number,
    input: UpdateWorkPlanItemRecord,
    tx: Transaction,
  ): Promise<WorkPlanItemData | null>;
  deleteWorkPlanItem(
    scope: TenantScope,
    itemId: number,
    tx: Transaction,
  ): Promise<boolean>;
  updateWorkPlanStatus(
    scope: TenantScope,
    workPlanId: number,
    input: {
      readonly status: WorkPlanStatusValue;
      readonly submittedForReviewAt?: Date | null;
      readonly reviewActaRef?: string | null;
      readonly reviewSummary?: string | null;
      readonly reviewedAt?: Date | null;
    },
    tx: Transaction,
  ): Promise<void>;
  updateWorkPlanItemDecision(
    scope: TenantScope,
    itemId: number,
    input: {
      readonly status: WorkPlanItemStatusValue;
      readonly decisionComment: string | null;
      readonly decidedById: number | null;
      readonly decidedAt: Date;
    },
    tx: Transaction,
  ): Promise<void>;
  createDecisionLog(
    scope: TenantScope,
    input: {
      readonly workPlanId: number;
      readonly workPlanItemId: number | null;
      readonly decision: string;
      readonly actaReference: string | null;
      readonly comment: string | null;
      readonly decidedById: number | null;
    },
    tx: Transaction,
  ): Promise<ScheduleDecisionLogData>;
  createScheduleEvent(
    scope: TenantScope,
    input: CreateScheduleEventRecord,
    tx: Transaction,
  ): Promise<ScheduleEventData>;
  updateScheduleEvent(
    scope: TenantScope,
    eventId: number,
    input: UpdateScheduleEventRecord,
    tx: Transaction,
  ): Promise<ScheduleEventData | null>;
  createEventRevision(
    scope: TenantScope,
    input: CreateEventRevisionRecord,
    tx: Transaction,
  ): Promise<ScheduleEventRevisionData>;
}
