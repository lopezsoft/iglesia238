export const ANNUAL_SCHEDULE_STATUSES = [
  'DRAFT',
  'IN_REVIEW',
  'APPROVED',
  'PUBLISHED',
  'CLOSED',
] as const;
export type AnnualScheduleStatusValue =
  (typeof ANNUAL_SCHEDULE_STATUSES)[number];

export const WORK_PLAN_DELIVERY_CHANNELS = [
  'PHYSICAL',
  'DOCUMENT',
  'SPREADSHEET',
  'WHATSAPP',
  'EMAIL',
  'IN_MEETING',
] as const;
export type WorkPlanDeliveryChannelValue =
  (typeof WORK_PLAN_DELIVERY_CHANNELS)[number];

export const WORK_PLAN_STATUSES = [
  'DRAFT',
  'PENDING_REVIEW',
  'UNDER_REVIEW',
  'CHANGES_REQUESTED',
  'REVIEWED',
  'CLOSED',
] as const;
export type WorkPlanStatusValue = (typeof WORK_PLAN_STATUSES)[number];

export const WORK_PLAN_ITEM_STATUSES = [
  'PROPOSED',
  'ADJUSTMENT_REQUESTED',
  'APPROVED',
  'REJECTED',
  'SCHEDULED',
  'CANCELLED',
] as const;
export type WorkPlanItemStatusValue = (typeof WORK_PLAN_ITEM_STATUSES)[number];

export const SCHEDULE_EVENT_STATUSES = [
  'TENTATIVE',
  'CONFIRMED',
  'RESCHEDULED',
  'COMPLETED',
  'CANCELLED',
] as const;
export type ScheduleEventStatusValue = (typeof SCHEDULE_EVENT_STATUSES)[number];

export const SCHEDULE_EVENT_SCOPES = [
  'CONGREGATION_WIDE',
  'DIRECTIVE_ONLY',
  'EXTERNAL',
] as const;
export type ScheduleEventScopeValue = (typeof SCHEDULE_EVENT_SCOPES)[number];

export const SCHEDULE_EVENT_CATEGORIES = [
  'SPECIAL_SERVICE',
  'CAMPAIGN',
  'WORKSHOP',
  'RETREAT',
  'EVANGELISM',
  'SOCIAL_WORK',
  'FUNDRAISING',
  'VBS',
  'MEETING',
  'ANNIVERSARY',
  'OTHER',
] as const;
export type ScheduleEventCategoryValue =
  (typeof SCHEDULE_EVENT_CATEGORIES)[number];

export const RECURRENCE_PATTERNS = [
  'NONE',
  'MONTHLY',
  'BIMONTHLY',
  'QUARTERLY',
] as const;
export type RecurrencePattern = (typeof RECURRENCE_PATTERNS)[number];

export const SPACE_COLOR_TOKENS = [
  'blue',
  'indigo',
  'emerald',
  'amber',
  'cyan',
  'coral',
  'purple',
  'slate',
] as const;
export type SpaceColorToken = (typeof SPACE_COLOR_TOKENS)[number];

export type DirectiveKindValue = 'LOCAL_BOARD' | 'COMMITTEE' | 'MINISTRY';

export interface DirectiveRef {
  readonly id: number;
  readonly name: string;
  readonly kind: DirectiveKindValue;
  readonly fundId: number | null;
  readonly isActive: boolean;
  readonly activeTermId: number | null;
  readonly activeTermLabel: string | null;
}

export interface MemberRef {
  readonly id: number;
  readonly fullName: string;
}

export interface BudgetLineRef {
  readonly id: number;
  readonly year: number;
  readonly fundId: number;
  readonly fundName: string;
  readonly accountCode: string;
  readonly accountName: string;
  readonly annualAmount: number;
}

export interface CongregationSpaceData {
  readonly id: number;
  readonly name: string;
  readonly capacity: number | null;
  readonly colorToken: string;
  readonly isExclusive: boolean;
  readonly isActive: boolean;
}

export interface AnnualScheduleData {
  readonly id: number | null;
  readonly year: number;
  readonly status: AnnualScheduleStatusValue;
  readonly approvalActaRef: string | null;
  readonly approvedAt: string | null;
  readonly approvedByName: string | null;
  readonly publishedAt: string | null;
  readonly closedAt: string | null;
  readonly notes: string | null;
}

export interface WorkPlanItemData {
  readonly id: number;
  readonly workPlanId: number;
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
  readonly preferredSpaceName: string | null;
  readonly estimatedBudget: number | null;
  readonly budgetLineId: number | null;
  readonly status: WorkPlanItemStatusValue;
  readonly decisionComment: string | null;
  readonly decidedAt: string | null;
  readonly displayOrder: number;
  readonly scheduledEventIds: readonly number[];
}

export interface DirectiveWorkPlanCounts {
  readonly total: number;
  readonly proposed: number;
  readonly adjustmentRequested: number;
  readonly approved: number;
  readonly rejected: number;
  readonly scheduled: number;
  readonly cancelled: number;
}

export interface DirectiveWorkPlanSummary {
  readonly id: number;
  readonly annualScheduleId: number;
  readonly year: number;
  readonly directiveId: number;
  readonly directiveName: string;
  readonly directiveKind: DirectiveKindValue;
  readonly directiveTermId: number | null;
  readonly objective: string | null;
  readonly status: WorkPlanStatusValue;
  readonly receivedOn: string | null;
  readonly receivedChannel: WorkPlanDeliveryChannelValue | null;
  readonly presenterLabel: string | null;
  readonly loadedByName: string | null;
  readonly submittedForReviewAt: string | null;
  readonly reviewActaRef: string | null;
  readonly reviewSummary: string | null;
  readonly reviewedAt: string | null;
  readonly counts: DirectiveWorkPlanCounts;
}

export interface ScheduleDecisionLogData {
  readonly id: number;
  readonly workPlanId: number;
  readonly workPlanItemId: number | null;
  readonly decision: string;
  readonly actaReference: string | null;
  readonly comment: string | null;
  readonly decidedByName: string | null;
  readonly decidedAt: string;
}

export interface DirectiveWorkPlanDetail extends DirectiveWorkPlanSummary {
  readonly items: readonly WorkPlanItemData[];
  readonly decisions: readonly ScheduleDecisionLogData[];
}

export interface ScheduleEventData {
  readonly id: number;
  readonly annualScheduleId: number;
  readonly year: number;
  readonly directiveId: number;
  readonly directiveName: string;
  readonly directiveKind: DirectiveKindValue;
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
  readonly spaceName: string | null;
  readonly spaceColorToken: string | null;
  readonly spaceIsExclusive: boolean;
  readonly externalLocation: string | null;
  readonly responsibleMemberId: number | null;
  readonly responsibleMemberName: string | null;
  readonly budgetLineId: number | null;
  readonly attendanceSessionId: number | null;
  readonly status: ScheduleEventStatusValue;
  readonly hasWarnings: boolean;
  readonly warningsAcknowledged: boolean;
  readonly conflictNote: string | null;
  readonly revisionCount: number;
}

export interface ScheduleEventRevisionData {
  readonly id: number;
  readonly revisionNumber: number;
  readonly previousStartsOn: string;
  readonly previousEndsOn: string;
  readonly previousStartMinute: number | null;
  readonly previousEndMinute: number | null;
  readonly previousSpaceId: number | null;
  readonly previousSpaceName: string | null;
  readonly newStartsOn: string;
  readonly newEndsOn: string;
  readonly newStartMinute: number | null;
  readonly newEndMinute: number | null;
  readonly newSpaceId: number | null;
  readonly newSpaceName: string | null;
  readonly reason: string;
  readonly changedByName: string | null;
  readonly changedAt: string;
}

export interface ScheduleEventDetail extends ScheduleEventData {
  readonly revisions: readonly ScheduleEventRevisionData[];
  readonly currentWarnings: readonly import('./conflict-rules/conflict-rule.interface.js').ConflictFinding[];
}

export interface ProposedCalendarItem {
  readonly itemId: number;
  readonly workPlanId: number;
  readonly directiveId: number;
  readonly directiveName: string;
  readonly workPlanStatus: WorkPlanStatusValue;
  readonly itemStatus: WorkPlanItemStatusValue;
  readonly title: string;
  readonly category: ScheduleEventCategoryValue;
  readonly scope: ScheduleEventScopeValue;
  readonly startsOn: string;
  readonly endsOn: string;
  readonly isAllDay: boolean;
  readonly startMinute: number | null;
  readonly endMinute: number | null;
  readonly preferredSpaceId: number | null;
  readonly preferredSpaceName: string | null;
}

export interface PlanningKpis {
  readonly totalEvents: number;
  readonly activeEvents: number;
  readonly confirmedEvents: number;
  readonly simultaneousWarningEvents: number;
  readonly workPlansTotal: number;
  readonly workPlansPendingReview: number;
  readonly approvedUnscheduledItems: number;
}

export interface PlanningOverview {
  readonly year: number;
  readonly availableYears: readonly number[];
  readonly congregationName: string;
  readonly schedule: AnnualScheduleData;
  readonly spaces: readonly CongregationSpaceData[];
  readonly directives: readonly DirectiveRef[];
  readonly members: readonly MemberRef[];
  readonly budgetLines: readonly BudgetLineRef[];
  readonly workPlans: readonly DirectiveWorkPlanSummary[];
  readonly proposedItems: readonly ProposedCalendarItem[];
  readonly events: readonly ScheduleEventData[];
  readonly kpis: PlanningKpis;
}

export interface QueueItemConflictSummary {
  readonly item: WorkPlanItemData;
  readonly findings: readonly import('./conflict-rules/conflict-rule.interface.js').ConflictFinding[];
}

export interface ReviewQueuePlan {
  readonly plan: DirectiveWorkPlanSummary;
  readonly warningItemsCount: number;
  readonly items: readonly QueueItemConflictSummary[];
}

export interface ImportRowError {
  readonly rowNumber: number;
  readonly title: string | null;
  readonly message: string;
}

export interface ImportItemsResult {
  readonly createdCount: number;
  readonly skippedCount: number;
  readonly errorCount: number;
  readonly rowErrors: readonly ImportRowError[];
  readonly items: readonly WorkPlanItemData[];
}

export interface BatchItemsResult {
  readonly createdCount: number;
  readonly skippedCount: number;
  readonly items: readonly WorkPlanItemData[];
}

export interface CopyScheduleResult {
  readonly sourceYear: number;
  readonly targetYear: number;
  readonly createdCount: number;
  readonly skippedCount: number;
}

export interface RecordDecisionsResult {
  readonly plan: DirectiveWorkPlanDetail;
  readonly decidedCount: number;
  readonly scheduledCount: number;
  readonly skippedDuplicates: number;
  readonly createdEvents: readonly ScheduleEventData[];
}
