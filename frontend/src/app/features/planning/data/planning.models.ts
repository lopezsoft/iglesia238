import { BadgeTone } from '../../../shared/ui/status-badge.component';

export type AnnualScheduleStatus = 'DRAFT' | 'IN_REVIEW' | 'APPROVED' | 'PUBLISHED' | 'CLOSED';
export type WorkPlanDeliveryChannel = 'PHYSICAL' | 'DOCUMENT' | 'SPREADSHEET' | 'WHATSAPP' | 'EMAIL' | 'IN_MEETING';
export type WorkPlanStatus = 'DRAFT' | 'PENDING_REVIEW' | 'UNDER_REVIEW' | 'CHANGES_REQUESTED' | 'REVIEWED' | 'CLOSED';
export type WorkPlanItemStatus = 'PROPOSED' | 'ADJUSTMENT_REQUESTED' | 'APPROVED' | 'REJECTED' | 'SCHEDULED' | 'CANCELLED';
export type ScheduleEventStatus = 'TENTATIVE' | 'CONFIRMED' | 'RESCHEDULED' | 'COMPLETED' | 'CANCELLED';
export type ScheduleEventScope = 'CONGREGATION_WIDE' | 'DIRECTIVE_ONLY' | 'EXTERNAL';
export type ScheduleEventCategory =
  | 'SPECIAL_SERVICE'
  | 'CAMPAIGN'
  | 'WORKSHOP'
  | 'RETREAT'
  | 'EVANGELISM'
  | 'SOCIAL_WORK'
  | 'FUNDRAISING'
  | 'VBS'
  | 'MEETING'
  | 'ANNIVERSARY'
  | 'OTHER';
export type RecurrencePattern = 'NONE' | 'MONTHLY' | 'BIMONTHLY' | 'QUARTERLY';
export type CalendarViewMode = 'year' | 'month' | 'week' | 'day' | 'agenda';
export type ConflictCode =
  | 'DUPLICATE_EVENT'
  | 'SPACE_CONFLICT'
  | 'EXCLUSIVE_CONGREGATION_CONFLICT'
  | 'RESPONSIBLE_CONFLICT'
  | 'DIRECTIVE_OVERLAP'
  | 'CROSS_DIRECTIVE_CONCURRENCY';

export interface DirectiveRef {
  readonly id: number;
  readonly name: string;
  readonly kind: 'LOCAL_BOARD' | 'COMMITTEE' | 'MINISTRY';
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

export interface CongregationSpace {
  readonly id: number;
  readonly name: string;
  readonly capacity: number | null;
  readonly colorToken: string;
  readonly isExclusive: boolean;
  readonly isActive: boolean;
}

export interface AnnualSchedule {
  readonly id: number | null;
  readonly year: number;
  readonly status: AnnualScheduleStatus;
  readonly approvalActaRef: string | null;
  readonly approvedAt: string | null;
  readonly approvedByName: string | null;
  readonly publishedAt: string | null;
  readonly closedAt: string | null;
  readonly notes: string | null;
}

export interface WorkPlanItem {
  readonly id: number;
  readonly workPlanId: number;
  readonly title: string;
  readonly description: string | null;
  readonly category: ScheduleEventCategory;
  readonly scope: ScheduleEventScope;
  readonly proposedStartsOn: string;
  readonly proposedEndsOn: string;
  readonly isAllDay: boolean;
  readonly startMinute: number | null;
  readonly endMinute: number | null;
  readonly preferredSpaceId: number | null;
  readonly preferredSpaceName: string | null;
  readonly estimatedBudget: number | null;
  readonly budgetLineId: number | null;
  readonly status: WorkPlanItemStatus;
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
  readonly directiveKind: 'LOCAL_BOARD' | 'COMMITTEE' | 'MINISTRY';
  readonly directiveTermId: number | null;
  readonly objective: string | null;
  readonly status: WorkPlanStatus;
  readonly receivedOn: string | null;
  readonly receivedChannel: WorkPlanDeliveryChannel | null;
  readonly presenterLabel: string | null;
  readonly loadedByName: string | null;
  readonly submittedForReviewAt: string | null;
  readonly reviewActaRef: string | null;
  readonly reviewSummary: string | null;
  readonly reviewedAt: string | null;
  readonly counts: DirectiveWorkPlanCounts;
}

export interface ScheduleDecisionLog {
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
  readonly items: readonly WorkPlanItem[];
  readonly decisions: readonly ScheduleDecisionLog[];
}

export interface ScheduleEvent {
  readonly id: number;
  readonly annualScheduleId: number;
  readonly year: number;
  readonly directiveId: number;
  readonly directiveName: string;
  readonly directiveKind: 'LOCAL_BOARD' | 'COMMITTEE' | 'MINISTRY';
  readonly workPlanItemId: number | null;
  readonly seriesGroupId: string | null;
  readonly title: string;
  readonly normalizedTitle: string;
  readonly description: string | null;
  readonly category: ScheduleEventCategory;
  readonly scope: ScheduleEventScope;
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
  readonly status: ScheduleEventStatus;
  readonly hasWarnings: boolean;
  readonly warningsAcknowledged: boolean;
  readonly conflictNote: string | null;
  readonly revisionCount: number;
}

export interface ConflictFinding {
  readonly code: ConflictCode;
  readonly severity: 'WARNING' | 'BLOCKING';
  readonly message: string;
  readonly conflictingEventId: number;
  readonly conflictingEventTitle: string;
  readonly conflictingDirectiveId: number;
  readonly conflictingDirectiveName: string;
  readonly conflictingStartsOn: string;
  readonly conflictingEndsOn: string;
  readonly conflictingTimeRange: string;
  readonly conflictingSpaceName: string | null;
}

export interface ScheduleEventRevision {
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

export interface ScheduleEventDetail extends ScheduleEvent {
  readonly revisions: readonly ScheduleEventRevision[];
  readonly currentWarnings: readonly ConflictFinding[];
}

export interface ProposedCalendarItem {
  readonly itemId: number;
  readonly workPlanId: number;
  readonly directiveId: number;
  readonly directiveName: string;
  readonly workPlanStatus: WorkPlanStatus;
  readonly itemStatus: WorkPlanItemStatus;
  readonly title: string;
  readonly category: ScheduleEventCategory;
  readonly scope: ScheduleEventScope;
  readonly startsOn: string;
  readonly endsOn: string;
  readonly isAllDay: boolean;
  readonly startMinute: number | null;
  readonly endMinute: number | null;
  readonly preferredSpaceId: number | null;
  readonly preferredSpaceName: string | null;
}

export interface PlanningOverview {
  readonly year: number;
  readonly availableYears: readonly number[];
  readonly congregationName: string;
  readonly schedule: AnnualSchedule;
  readonly spaces: readonly CongregationSpace[];
  readonly directives: readonly DirectiveRef[];
  readonly members: readonly MemberRef[];
  readonly budgetLines: readonly BudgetLineRef[];
  readonly workPlans: readonly DirectiveWorkPlanSummary[];
  readonly proposedItems: readonly ProposedCalendarItem[];
  readonly events: readonly ScheduleEvent[];
  readonly kpis: {
    readonly totalEvents: number;
    readonly activeEvents: number;
    readonly confirmedEvents: number;
    readonly simultaneousWarningEvents: number;
    readonly workPlansTotal: number;
    readonly workPlansPendingReview: number;
    readonly approvedUnscheduledItems: number;
  };
}

export interface ReviewQueuePlan {
  readonly plan: DirectiveWorkPlanSummary;
  readonly warningItemsCount: number;
  readonly items: readonly {
    readonly item: WorkPlanItem;
    readonly findings: readonly ConflictFinding[];
  }[];
}

export interface CheckConflictsResult {
  readonly severity: 'NONE' | 'WARNING' | 'BLOCKING';
  readonly hasBlocking: boolean;
  readonly hasWarnings: boolean;
  readonly findings: readonly ConflictFinding[];
  readonly blocking: readonly ConflictFinding[];
  readonly warnings: readonly ConflictFinding[];
  readonly suggestedDates: readonly { readonly startsOn: string; readonly endsOn: string }[];
  readonly occurrenceCount: number;
}

export interface ImportItemsResult {
  readonly createdCount: number;
  readonly skippedCount: number;
  readonly errorCount: number;
  readonly rowErrors: readonly { readonly rowNumber: number; readonly title: string | null; readonly message: string }[];
  readonly items: readonly WorkPlanItem[];
}

export interface BatchItemsResult {
  readonly createdCount: number;
  readonly skippedCount: number;
  readonly items: readonly WorkPlanItem[];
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
  readonly createdEvents: readonly ScheduleEvent[];
}

export interface SaveWorkPlanItemInput {
  readonly title: string;
  readonly description?: string | null;
  readonly category?: ScheduleEventCategory;
  readonly scope?: ScheduleEventScope;
  readonly proposedStartsOn: string;
  readonly proposedEndsOn: string;
  readonly isAllDay: boolean;
  readonly startMinute?: number | null;
  readonly endMinute?: number | null;
  readonly preferredSpaceId?: number | null;
  readonly estimatedBudget?: number | null;
  readonly budgetLineId?: number | null;
}

export interface SaveScheduleEventInput {
  readonly year: number;
  readonly directiveId: number;
  readonly title: string;
  readonly description?: string | null;
  readonly category?: ScheduleEventCategory;
  readonly scope?: ScheduleEventScope;
  readonly startsOn: string;
  readonly endsOn: string;
  readonly isAllDay: boolean;
  readonly startMinute?: number | null;
  readonly endMinute?: number | null;
  readonly spaceId?: number | null;
  readonly externalLocation?: string | null;
  readonly responsibleMemberId?: number | null;
  readonly budgetLineId?: number | null;
  readonly status?: Exclude<ScheduleEventStatus, 'CANCELLED'>;
  readonly recurrence?: RecurrencePattern;
  readonly recurrenceCount?: number;
  readonly acknowledgeWarnings?: boolean;
  readonly conflictNote?: string | null;
}

export interface MoveScheduleEventInput {
  readonly startsOn: string;
  readonly endsOn: string;
  readonly isAllDay: boolean;
  readonly startMinute?: number | null;
  readonly endMinute?: number | null;
  readonly spaceId?: number | null;
  readonly reason: string;
  readonly acknowledgeWarnings?: boolean;
  readonly conflictNote?: string | null;
}

export const SCHEDULE_STATUS_META: Readonly<Record<AnnualScheduleStatus, { label: string; tone: BadgeTone }>> = {
  DRAFT: { label: 'En preparación', tone: 'neutral' },
  IN_REVIEW: { label: 'En consolidación / Junta', tone: 'warning' },
  APPROVED: { label: 'Aprobado por Junta', tone: 'info' },
  PUBLISHED: { label: 'Publicado oficial', tone: 'success' },
  CLOSED: { label: 'Vigencia cerrada', tone: 'indigo' },
};

export const WORK_PLAN_STATUS_META: Readonly<Record<WorkPlanStatus, { label: string; tone: BadgeTone }>> = {
  DRAFT: { label: 'En carga (Secretaría)', tone: 'neutral' },
  PENDING_REVIEW: { label: 'Radicado para Junta', tone: 'info' },
  UNDER_REVIEW: { label: 'En revisión', tone: 'warning' },
  CHANGES_REQUESTED: { label: 'Ajustes solicitados', tone: 'warning' },
  REVIEWED: { label: 'Revisado por Junta', tone: 'success' },
  CLOSED: { label: 'Cerrado', tone: 'indigo' },
};

export const WORK_PLAN_ITEM_STATUS_META: Readonly<Record<WorkPlanItemStatus, { label: string; tone: BadgeTone }>> = {
  PROPOSED: { label: 'Propuesto', tone: 'info' },
  ADJUSTMENT_REQUESTED: { label: 'Ajuste solicitado', tone: 'warning' },
  APPROVED: { label: 'Aprobado Junta', tone: 'cyan' },
  REJECTED: { label: 'Desaprobado', tone: 'danger' },
  SCHEDULED: { label: 'Programado', tone: 'success' },
  CANCELLED: { label: 'Cancelado', tone: 'neutral' },
};

export const EVENT_STATUS_META: Readonly<Record<ScheduleEventStatus, { label: string; tone: BadgeTone }>> = {
  TENTATIVE: { label: 'Tentativo', tone: 'warning' },
  CONFIRMED: { label: 'Confirmado', tone: 'success' },
  RESCHEDULED: { label: 'Reprogramado', tone: 'indigo' },
  COMPLETED: { label: 'Realizado', tone: 'cyan' },
  CANCELLED: { label: 'Cancelado', tone: 'danger' },
};

export const DELIVERY_CHANNEL_LABELS: Readonly<Record<WorkPlanDeliveryChannel, string>> = {
  PHYSICAL: 'Documento físico / impreso',
  DOCUMENT: 'Word / PDF',
  SPREADSHEET: 'Hoja de cálculo (Excel/CSV)',
  WHATSAPP: 'WhatsApp',
  EMAIL: 'Correo electrónico',
  IN_MEETING: 'Entregado en reunión de Junta',
};

export const CATEGORY_LABELS: Readonly<Record<ScheduleEventCategory, string>> = {
  SPECIAL_SERVICE: 'Culto especial',
  CAMPAIGN: 'Campaña / Confraternidad',
  WORKSHOP: 'Taller / Capacitación',
  RETREAT: 'Retiro / Campamento / Vigilia',
  EVANGELISM: 'Evangelismo',
  SOCIAL_WORK: 'Obra social',
  FUNDRAISING: 'Actividad pro-fondos',
  VBS: 'Escuela Bíblica (EBDV)',
  MEETING: 'Reunión / Junta',
  ANNIVERSARY: 'Aniversario',
  OTHER: 'Otra actividad',
};

export const SCOPE_LABELS: Readonly<Record<ScheduleEventScope, string>> = {
  CONGREGATION_WIDE: 'Toda la congregación',
  DIRECTIVE_ONLY: 'Solo directiva / comité',
  EXTERNAL: 'Externo / fuera de sede',
};

export const RECURRENCE_LABELS: Readonly<Record<RecurrencePattern, string>> = {
  NONE: 'Evento único (sin repetición)',
  MONTHLY: 'Mensual',
  BIMONTHLY: 'Bimestral (cada 2 meses)',
  QUARTERLY: 'Trimestral (cada 3 meses)',
};

export const SPACE_COLOR_OPTIONS: readonly { readonly value: string; readonly label: string }[] = [
  { value: 'blue', label: 'Azul institucional' },
  { value: 'indigo', label: 'Índigo' },
  { value: 'emerald', label: 'Esmeralda' },
  { value: 'amber', label: 'Ámbar' },
  { value: 'cyan', label: 'Cian' },
  { value: 'coral', label: 'Coral' },
  { value: 'purple', label: 'Púrpura' },
  { value: 'slate', label: 'Pizarra' },
];
