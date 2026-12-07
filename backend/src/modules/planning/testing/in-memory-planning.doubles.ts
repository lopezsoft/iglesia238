import type { CongregationLookup } from '../../../common/accounting/congregation-lookup.port.js';
import type {
  AuditEntry,
  AuditRecorder,
} from '../../../common/audit/audit-recorder.port.js';
import type {
  Transaction,
  TransactionRunner,
} from '../../../common/persistence/transaction.js';
import type { TenantScope } from '../../../common/tenancy/tenant-scope.js';
import { Clock } from '../../../common/time/bogota-time.js';
import type {
  CreateEventRevisionRecord,
  CreateScheduleEventRecord,
  CreateWorkPlanItemRecord,
  ListEventsFilter,
  PlanningReader,
  PlanningWriter,
  UpdateScheduleEventRecord,
  UpdateWorkPlanItemRecord,
} from '../application/ports/planning.repository.port.js';
import type {
  BudgetLookupPort,
  GovernanceLookupPort,
} from '../application/ports/lookups.port.js';
import type {
  AnnualScheduleData,
  AnnualScheduleStatusValue,
  BudgetLineRef,
  CongregationSpaceData,
  DirectiveRef,
  DirectiveWorkPlanCounts,
  DirectiveWorkPlanDetail,
  DirectiveWorkPlanSummary,
  MemberRef,
  ProposedCalendarItem,
  ScheduleDecisionLogData,
  ScheduleEventData,
  ScheduleEventRevisionData,
  WorkPlanDeliveryChannelValue,
  WorkPlanItemData,
  WorkPlanItemStatusValue,
  WorkPlanStatusValue,
} from '../domain/planning.models.js';

export class FakePlanningClock extends Clock {
  constructor(private current = new Date('2026-01-15T14:00:00.000Z')) {
    super();
  }

  now(): Date {
    return new Date(this.current.getTime());
  }

  set(date: Date): void {
    this.current = date;
  }
}

export class FakePlanningTransactions implements TransactionRunner {
  async run<T>(work: (transaction: Transaction) => Promise<T>): Promise<T> {
    return work({ kind: 'transaction' });
  }
}

export class FakePlanningAudit implements AuditRecorder {
  readonly entries: AuditEntry[] = [];

  async record(entry: AuditEntry): Promise<void> {
    this.entries.push(entry);
  }
}

interface ScopedSpace extends CongregationSpaceData {
  readonly denominationId: number;
  readonly congregationId: number;
}

interface ScopedSchedule extends AnnualScheduleData {
  readonly id: number;
  readonly denominationId: number;
  readonly congregationId: number;
}

interface ScopedWorkPlan {
  readonly id: number;
  readonly denominationId: number;
  readonly congregationId: number;
  readonly annualScheduleId: number;
  readonly year: number;
  readonly directiveId: number;
  readonly directiveName: string;
  readonly directiveKind: DirectiveRef['kind'];
  directiveTermId: number | null;
  objective: string | null;
  status: WorkPlanStatusValue;
  receivedOn: string | null;
  receivedChannel: WorkPlanDeliveryChannelValue | null;
  presenterLabel: string | null;
  loadedByName: string | null;
  submittedForReviewAt: string | null;
  reviewActaRef: string | null;
  reviewSummary: string | null;
  reviewedAt: string | null;
}

interface ScopedWorkPlanItem extends WorkPlanItemData {
  readonly denominationId: number;
  readonly congregationId: number;
  status: WorkPlanItemStatusValue;
  decisionComment: string | null;
  decidedAt: string | null;
}

interface ScopedEvent extends ScheduleEventData {
  readonly denominationId: number;
  readonly congregationId: number;
  activeKey: boolean | null;
  dedupFingerprint: string;
}

interface ScopedRevision extends ScheduleEventRevisionData {
  readonly denominationId: number;
  readonly congregationId: number;
  readonly scheduleEventId: number;
}

interface ScopedDecisionLog extends ScheduleDecisionLogData {
  readonly denominationId: number;
  readonly congregationId: number;
}

function summarize(items: readonly ScopedWorkPlanItem[]): DirectiveWorkPlanCounts {
  return {
    total: items.length,
    proposed: items.filter((i) => i.status === 'PROPOSED').length,
    adjustmentRequested: items.filter((i) => i.status === 'ADJUSTMENT_REQUESTED')
      .length,
    approved: items.filter((i) => i.status === 'APPROVED').length,
    rejected: items.filter((i) => i.status === 'REJECTED').length,
    scheduled: items.filter((i) => i.status === 'SCHEDULED').length,
    cancelled: items.filter((i) => i.status === 'CANCELLED').length,
  };
}

export class InMemoryPlanningStore
  implements
    PlanningReader,
    PlanningWriter,
    GovernanceLookupPort,
    BudgetLookupPort,
    CongregationLookup
{
  private nextId = 1;
  readonly congregations = new Map<
    number,
    { denominationId: number; name: string }
  >();
  readonly directives = new Map<
    number,
    DirectiveRef & { denominationId: number; congregationId: number }
  >();
  readonly members = new Map<
    number,
    MemberRef & { denominationId: number; congregationId: number }
  >();
  readonly budgetLines = new Map<
    number,
    BudgetLineRef & { denominationId: number; congregationId: number }
  >();

  private spaces: ScopedSpace[] = [];
  private schedules: ScopedSchedule[] = [];
  private plans: ScopedWorkPlan[] = [];
  private items: ScopedWorkPlanItem[] = [];
  private events: ScopedEvent[] = [];
  private revisions: ScopedRevision[] = [];
  private decisionLogs: ScopedDecisionLog[] = [];

  constructor(private readonly clock: Clock = new FakePlanningClock()) {}

  private matchesScope(
    row: { denominationId: number; congregationId: number },
    scope: TenantScope,
  ): boolean {
    return (
      row.denominationId === scope.denominationId &&
      row.congregationId === scope.requireCongregationId()
    );
  }

  async nameOf(
    scope: TenantScope,
    congregationId: number,
  ): Promise<string | null> {
    const cong = this.congregations.get(congregationId);
    if (!cong || cong.denominationId !== scope.denominationId) {
      return null;
    }
    return cong.name;
  }

  async listDirectives(scope: TenantScope): Promise<DirectiveRef[]> {
    return [...this.directives.values()].filter((d) =>
      this.matchesScope(d, scope),
    );
  }

  async findDirective(
    scope: TenantScope,
    directiveId: number,
  ): Promise<DirectiveRef | null> {
    const d = this.directives.get(directiveId);
    return d && this.matchesScope(d, scope) ? d : null;
  }

  async listActiveMembers(scope: TenantScope): Promise<MemberRef[]> {
    return [...this.members.values()].filter((m) => this.matchesScope(m, scope));
  }

  async findMember(
    scope: TenantScope,
    memberId: number,
  ): Promise<MemberRef | null> {
    const m = this.members.get(memberId);
    return m && this.matchesScope(m, scope) ? m : null;
  }

  async findDirectiveTerm(
    scope: TenantScope,
    directiveId: number,
    termId: number,
  ): Promise<{ id: number } | null> {
    const d = await this.findDirective(scope, directiveId);
    if (!d || d.activeTermId !== termId) {
      return null;
    }
    return { id: termId };
  }

  async listCommitteeLines(
    scope: TenantScope,
    year: number,
  ): Promise<BudgetLineRef[]> {
    return [...this.budgetLines.values()].filter(
      (b) => this.matchesScope(b, scope) && b.year === year,
    );
  }

  async findCommitteeLine(
    scope: TenantScope,
    lineId: number,
  ): Promise<BudgetLineRef | null> {
    const line = this.budgetLines.get(lineId);
    return line && this.matchesScope(line, scope) ? line : null;
  }

  async listAvailableYears(scope: TenantScope): Promise<number[]> {
    return this.schedules
      .filter((s) => this.matchesScope(s, scope))
      .map((s) => s.year);
  }

  async findScheduleByYear(
    scope: TenantScope,
    year: number,
  ): Promise<AnnualScheduleData | null> {
    return (
      this.schedules.find(
        (s) => this.matchesScope(s, scope) && s.year === year,
      ) ?? null
    );
  }

  async findScheduleById(
    scope: TenantScope,
    scheduleId: number,
  ): Promise<AnnualScheduleData | null> {
    return (
      this.schedules.find(
        (s) => this.matchesScope(s, scope) && s.id === scheduleId,
      ) ?? null
    );
  }

  async ensureScheduleForYear(
    scope: TenantScope,
    year: number,
  ): Promise<AnnualScheduleData> {
    const found = await this.findScheduleByYear(scope, year);
    if (found) {
      return found;
    }
    const created: ScopedSchedule = {
      id: this.nextId++,
      denominationId: scope.denominationId,
      congregationId: scope.requireCongregationId(),
      year,
      status: 'DRAFT',
      approvalActaRef: null,
      approvedAt: null,
      approvedByName: null,
      publishedAt: null,
      closedAt: null,
      notes: null,
    };
    this.schedules.push(created);
    return created;
  }

  async lockScheduleForUpdate(
    scope: TenantScope,
    scheduleId: number,
  ): Promise<AnnualScheduleData | null> {
    return this.findScheduleById(scope, scheduleId);
  }

  async updateScheduleStatus(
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
  ): Promise<AnnualScheduleData | null> {
    const idx = this.schedules.findIndex(
      (s) => this.matchesScope(s, scope) && s.id === scheduleId,
    );
    if (idx === -1) {
      return null;
    }
    const prev = this.schedules[idx];
    const next: ScopedSchedule = {
      ...prev,
      status: input.status,
      approvalActaRef:
        input.approvalActaRef !== undefined
          ? input.approvalActaRef
          : prev.approvalActaRef,
      approvedAt:
        input.approvedAt !== undefined
          ? (input.approvedAt?.toISOString() ?? null)
          : prev.approvedAt,
      approvedByName:
        input.approvedById !== undefined ? 'Pastor Local' : prev.approvedByName,
      publishedAt:
        input.publishedAt !== undefined
          ? (input.publishedAt?.toISOString() ?? null)
          : prev.publishedAt,
      closedAt:
        input.closedAt !== undefined
          ? (input.closedAt?.toISOString() ?? null)
          : prev.closedAt,
      notes: input.notes !== undefined ? input.notes : prev.notes,
    };
    this.schedules[idx] = next;
    return next;
  }

  async listSpaces(scope: TenantScope): Promise<CongregationSpaceData[]> {
    return this.spaces.filter((s) => this.matchesScope(s, scope));
  }

  async findSpaceById(
    scope: TenantScope,
    spaceId: number,
  ): Promise<CongregationSpaceData | null> {
    return (
      this.spaces.find((s) => this.matchesScope(s, scope) && s.id === spaceId) ??
      null
    );
  }

  async findSpaceByName(
    scope: TenantScope,
    name: string,
    excludeId?: number,
  ): Promise<CongregationSpaceData | null> {
    return (
      this.spaces.find(
        (s) =>
          this.matchesScope(s, scope) &&
          s.name === name &&
          (excludeId === undefined || s.id !== excludeId),
      ) ?? null
    );
  }

  async createSpace(
    scope: TenantScope,
    input: {
      readonly name: string;
      readonly capacity: number | null;
      readonly colorToken: string;
      readonly isExclusive: boolean;
      readonly isActive: boolean;
    },
  ): Promise<CongregationSpaceData> {
    const space: ScopedSpace = {
      id: this.nextId++,
      denominationId: scope.denominationId,
      congregationId: scope.requireCongregationId(),
      name: input.name,
      capacity: input.capacity,
      colorToken: input.colorToken,
      isExclusive: input.isExclusive,
      isActive: input.isActive,
    };
    this.spaces.push(space);
    return space;
  }

  async updateSpace(
    scope: TenantScope,
    spaceId: number,
    input: {
      readonly name?: string;
      readonly capacity?: number | null;
      readonly colorToken?: string;
      readonly isExclusive?: boolean;
      readonly isActive?: boolean;
    },
  ): Promise<CongregationSpaceData | null> {
    const idx = this.spaces.findIndex(
      (s) => this.matchesScope(s, scope) && s.id === spaceId,
    );
    if (idx === -1) {
      return null;
    }
    const prev = this.spaces[idx];
    const next: ScopedSpace = {
      ...prev,
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.capacity !== undefined ? { capacity: input.capacity } : {}),
      ...(input.colorToken !== undefined ? { colorToken: input.colorToken } : {}),
      ...(input.isExclusive !== undefined ? { isExclusive: input.isExclusive } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    };
    this.spaces[idx] = next;
    return next;
  }

  private planItemsOf(planId: number): ScopedWorkPlanItem[] {
    return this.items
      .filter((i) => i.workPlanId === planId)
      .sort((a, b) => a.displayOrder - b.displayOrder || a.id - b.id)
      .map((i) => ({
        ...i,
        scheduledEventIds: this.events
          .filter((e) => e.workPlanItemId === i.id && e.status !== 'CANCELLED')
          .map((e) => e.id),
      }));
  }

  private toPlanSummary(plan: ScopedWorkPlan): DirectiveWorkPlanSummary {
    return {
      ...plan,
      counts: summarize(this.planItemsOf(plan.id)),
    };
  }

  private toPlanDetail(plan: ScopedWorkPlan): DirectiveWorkPlanDetail {
    return {
      ...this.toPlanSummary(plan),
      items: this.planItemsOf(plan.id),
      decisions: this.decisionLogs.filter((d) => d.workPlanId === plan.id),
    };
  }

  async listWorkPlanSummariesByYear(
    scope: TenantScope,
    year: number,
  ): Promise<DirectiveWorkPlanSummary[]> {
    return this.plans
      .filter((p) => this.matchesScope(p, scope) && p.year === year)
      .map((p) => this.toPlanSummary(p));
  }

  async findWorkPlanById(
    scope: TenantScope,
    workPlanId: number,
  ): Promise<DirectiveWorkPlanDetail | null> {
    const plan = this.plans.find(
      (p) => this.matchesScope(p, scope) && p.id === workPlanId,
    );
    return plan ? this.toPlanDetail(plan) : null;
  }

  async findWorkPlanByScheduleAndDirective(
    scope: TenantScope,
    annualScheduleId: number,
    directiveId: number,
  ): Promise<DirectiveWorkPlanDetail | null> {
    const plan = this.plans.find(
      (p) =>
        this.matchesScope(p, scope) &&
        p.annualScheduleId === annualScheduleId &&
        p.directiveId === directiveId,
    );
    return plan ? this.toPlanDetail(plan) : null;
  }

  async findWorkPlanItemById(
    scope: TenantScope,
    itemId: number,
  ): Promise<{
    item: WorkPlanItemData;
    workPlan: DirectiveWorkPlanSummary;
  } | null> {
    const item = this.items.find(
      (i) => this.matchesScope(i, scope) && i.id === itemId,
    );
    if (!item) {
      return null;
    }
    const plan = this.plans.find((p) => p.id === item.workPlanId)!;
    return { item, workPlan: this.toPlanSummary(plan) };
  }

  async listPendingPlanItemsByYear(
    scope: TenantScope,
    year: number,
  ): Promise<ProposedCalendarItem[]> {
    return this.items
      .filter((i) => {
        if (!this.matchesScope(i, scope)) {
          return false;
        }
        const plan = this.plans.find((p) => p.id === i.workPlanId);
        return (
          plan &&
          plan.year === year &&
          ['PROPOSED', 'ADJUSTMENT_REQUESTED', 'APPROVED'].includes(i.status)
        );
      })
      .map((i) => {
        const plan = this.plans.find((p) => p.id === i.workPlanId)!;
        return {
          itemId: i.id,
          workPlanId: plan.id,
          directiveId: plan.directiveId,
          directiveName: plan.directiveName,
          workPlanStatus: plan.status,
          itemStatus: i.status,
          title: i.title,
          category: i.category,
          scope: i.scope,
          startsOn: i.proposedStartsOn,
          endsOn: i.proposedEndsOn,
          isAllDay: i.isAllDay,
          startMinute: i.startMinute,
          endMinute: i.endMinute,
          preferredSpaceId: i.preferredSpaceId,
          preferredSpaceName: i.preferredSpaceName,
        };
      });
  }

  async listReviewQueuePlans(
    scope: TenantScope,
    year: number,
  ): Promise<DirectiveWorkPlanDetail[]> {
    return this.plans
      .filter(
        (p) =>
          this.matchesScope(p, scope) &&
          p.year === year &&
          (p.status === 'PENDING_REVIEW' || p.status === 'UNDER_REVIEW'),
      )
      .map((p) => this.toPlanDetail(p));
  }

  async upsertWorkPlan(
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
  ): Promise<{ plan: DirectiveWorkPlanSummary; created: boolean }> {
    const existing = this.plans.find(
      (p) =>
        this.matchesScope(p, scope) &&
        p.annualScheduleId === input.annualScheduleId &&
        p.directiveId === input.directiveId,
    );
    if (existing) {
      existing.directiveTermId = input.directiveTermId;
      existing.objective = input.objective;
      existing.receivedOn = input.receivedOn;
      existing.receivedChannel = input.receivedChannel;
      existing.presenterLabel = input.presenterLabel;
      return { plan: this.toPlanSummary(existing), created: false };
    }
    const schedule = this.schedules.find(
      (s) => s.id === input.annualScheduleId,
    )!;
    const directive = this.directives.get(input.directiveId)!;
    const plan: ScopedWorkPlan = {
      id: this.nextId++,
      denominationId: scope.denominationId,
      congregationId: scope.requireCongregationId(),
      annualScheduleId: input.annualScheduleId,
      year: schedule.year,
      directiveId: directive.id,
      directiveName: directive.name,
      directiveKind: directive.kind,
      directiveTermId: input.directiveTermId,
      objective: input.objective,
      status: 'DRAFT',
      receivedOn: input.receivedOn,
      receivedChannel: input.receivedChannel,
      presenterLabel: input.presenterLabel,
      loadedByName: input.loadedById !== null ? 'Secretaría' : null,
      submittedForReviewAt: null,
      reviewActaRef: null,
      reviewSummary: null,
      reviewedAt: null,
    };
    this.plans.push(plan);
    return { plan: this.toPlanSummary(plan), created: true };
  }

  async createWorkPlanItem(
    scope: TenantScope,
    workPlanId: number,
    input: CreateWorkPlanItemRecord,
  ): Promise<WorkPlanItemData> {
    const space =
      input.preferredSpaceId !== null
        ? await this.findSpaceById(scope, input.preferredSpaceId)
        : null;
    const item: ScopedWorkPlanItem = {
      id: this.nextId++,
      denominationId: scope.denominationId,
      congregationId: scope.requireCongregationId(),
      workPlanId,
      title: input.title,
      description: input.description,
      category: input.category,
      scope: input.scope,
      proposedStartsOn: input.proposedStartsOn,
      proposedEndsOn: input.proposedEndsOn,
      isAllDay: input.isAllDay,
      startMinute: input.startMinute,
      endMinute: input.endMinute,
      preferredSpaceId: input.preferredSpaceId,
      preferredSpaceName: space?.name ?? null,
      estimatedBudget: input.estimatedBudget,
      budgetLineId: input.budgetLineId,
      status: 'PROPOSED',
      decisionComment: null,
      decidedAt: null,
      displayOrder: input.displayOrder,
      scheduledEventIds: [],
    };
    this.items.push(item);
    return item;
  }

  async updateWorkPlanItem(
    scope: TenantScope,
    itemId: number,
    input: UpdateWorkPlanItemRecord,
  ): Promise<WorkPlanItemData | null> {
    const idx = this.items.findIndex(
      (i) => this.matchesScope(i, scope) && i.id === itemId,
    );
    if (idx === -1) {
      return null;
    }
    const prev = this.items[idx];
    const nextSpaceId =
      input.preferredSpaceId !== undefined
        ? input.preferredSpaceId
        : prev.preferredSpaceId;
    const space =
      nextSpaceId !== null ? await this.findSpaceById(scope, nextSpaceId) : null;
    const next: ScopedWorkPlanItem = {
      ...prev,
      ...input,
      preferredSpaceName: space?.name ?? null,
    };
    this.items[idx] = next;
    return next;
  }

  async deleteWorkPlanItem(scope: TenantScope, itemId: number): Promise<boolean> {
    const before = this.items.length;
    this.items = this.items.filter(
      (i) => !(this.matchesScope(i, scope) && i.id === itemId),
    );
    return this.items.length < before;
  }

  async updateWorkPlanStatus(
    scope: TenantScope,
    workPlanId: number,
    input: {
      readonly status: WorkPlanStatusValue;
      readonly submittedForReviewAt?: Date | null;
      readonly reviewActaRef?: string | null;
      readonly reviewSummary?: string | null;
      readonly reviewedAt?: Date | null;
    },
  ): Promise<void> {
    const plan = this.plans.find(
      (p) => this.matchesScope(p, scope) && p.id === workPlanId,
    );
    if (!plan) {
      return;
    }
    plan.status = input.status;
    if (input.submittedForReviewAt !== undefined) {
      plan.submittedForReviewAt =
        input.submittedForReviewAt?.toISOString() ?? null;
    }
    if (input.reviewActaRef !== undefined) {
      plan.reviewActaRef = input.reviewActaRef;
    }
    if (input.reviewSummary !== undefined) {
      plan.reviewSummary = input.reviewSummary;
    }
    if (input.reviewedAt !== undefined) {
      plan.reviewedAt = input.reviewedAt?.toISOString() ?? null;
    }
  }

  async updateWorkPlanItemDecision(
    scope: TenantScope,
    itemId: number,
    input: {
      readonly status: WorkPlanItemStatusValue;
      readonly decisionComment: string | null;
      readonly decidedById: number | null;
      readonly decidedAt: Date;
    },
  ): Promise<void> {
    const item = this.items.find(
      (i) => this.matchesScope(i, scope) && i.id === itemId,
    );
    if (!item) {
      return;
    }
    item.status = input.status;
    item.decisionComment = input.decisionComment;
    item.decidedAt = input.decidedAt.toISOString();
  }

  async createDecisionLog(
    scope: TenantScope,
    input: {
      readonly workPlanId: number;
      readonly workPlanItemId: number | null;
      readonly decision: string;
      readonly actaReference: string | null;
      readonly comment: string | null;
      readonly decidedById: number | null;
    },
  ): Promise<ScheduleDecisionLogData> {
    const row: ScopedDecisionLog = {
      id: this.nextId++,
      denominationId: scope.denominationId,
      congregationId: scope.requireCongregationId(),
      workPlanId: input.workPlanId,
      workPlanItemId: input.workPlanItemId,
      decision: input.decision,
      actaReference: input.actaReference,
      comment: input.comment,
      decidedByName: input.decidedById !== null ? 'Junta Local' : null,
      decidedAt: this.clock.now().toISOString(),
    };
    this.decisionLogs.unshift(row);
    return row;
  }

  async listEvents(
    scope: TenantScope,
    filters: ListEventsFilter,
  ): Promise<ScheduleEventData[]> {
    return this.events
      .filter((e) => {
        if (!this.matchesScope(e, scope) || e.year !== filters.year) {
          return false;
        }
        if (filters.directiveId !== undefined && e.directiveId !== filters.directiveId) {
          return false;
        }
        if (filters.spaceId !== undefined && e.spaceId !== filters.spaceId) {
          return false;
        }
        if (filters.status !== undefined) {
          return e.status === filters.status;
        }
        if (!filters.includeCancelled && e.status === 'CANCELLED') {
          return false;
        }
        if (filters.from && e.endsOn < filters.from) {
          return false;
        }
        if (filters.to && e.startsOn > filters.to) {
          return false;
        }
        return true;
      })
      .map((e) => ({
        ...e,
        revisionCount: this.revisions.filter((r) => r.scheduleEventId === e.id)
          .length,
      }))
      .sort((a, b) => a.startsOn.localeCompare(b.startsOn) || a.id - b.id);
  }

  async findEventById(
    scope: TenantScope,
    eventId: number,
  ): Promise<ScheduleEventData | null> {
    const found = this.events.find(
      (e) => this.matchesScope(e, scope) && e.id === eventId,
    );
    if (!found) {
      return null;
    }
    return {
      ...found,
      revisionCount: this.revisions.filter((r) => r.scheduleEventId === found.id)
        .length,
    };
  }

  async createScheduleEvent(
    scope: TenantScope,
    input: CreateScheduleEventRecord,
  ): Promise<ScheduleEventData> {
    const collision = this.events.find(
      (e) =>
        e.annualScheduleId === input.annualScheduleId &&
        e.dedupFingerprint === input.dedupFingerprint &&
        e.activeKey === true,
    );
    if (collision) {
      throw Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
    }
    const schedule = this.schedules.find(
      (s) => s.id === input.annualScheduleId,
    )!;
    const directive = this.directives.get(input.directiveId)!;
    const space =
      input.spaceId !== null ? await this.findSpaceById(scope, input.spaceId) : null;
    const member =
      input.responsibleMemberId !== null
        ? this.members.get(input.responsibleMemberId)
        : undefined;

    const event: ScopedEvent = {
      id: this.nextId++,
      denominationId: scope.denominationId,
      congregationId: scope.requireCongregationId(),
      annualScheduleId: input.annualScheduleId,
      year: schedule.year,
      directiveId: directive.id,
      directiveName: directive.name,
      directiveKind: directive.kind,
      workPlanItemId: input.workPlanItemId,
      seriesGroupId: input.seriesGroupId,
      title: input.title,
      normalizedTitle: input.normalizedTitle,
      description: input.description,
      category: input.category,
      scope: input.scope,
      startsOn: input.startsOn,
      endsOn: input.endsOn,
      isAllDay: input.isAllDay,
      startMinute: input.startMinute,
      endMinute: input.endMinute,
      spaceId: input.spaceId,
      spaceName: space?.name ?? null,
      spaceColorToken: space?.colorToken ?? null,
      spaceIsExclusive: space?.isExclusive ?? false,
      externalLocation: input.externalLocation,
      responsibleMemberId: input.responsibleMemberId,
      responsibleMemberName: member?.fullName ?? null,
      budgetLineId: input.budgetLineId,
      attendanceSessionId: null,
      status: input.status,
      hasWarnings: input.hasWarnings,
      warningsAcknowledged: input.warningsAcknowledged,
      conflictNote: input.conflictNote,
      revisionCount: 0,
      activeKey: true,
      dedupFingerprint: input.dedupFingerprint,
    };
    this.events.push(event);
    return event;
  }

  async updateScheduleEvent(
    scope: TenantScope,
    eventId: number,
    input: UpdateScheduleEventRecord,
  ): Promise<ScheduleEventData | null> {
    const idx = this.events.findIndex(
      (e) => this.matchesScope(e, scope) && e.id === eventId,
    );
    if (idx === -1) {
      return null;
    }
    const prev = this.events[idx];
    const nextFingerprint = input.dedupFingerprint ?? prev.dedupFingerprint;
    const nextActiveKey =
      input.activeKey !== undefined ? input.activeKey : prev.activeKey;
    if (nextActiveKey === true) {
      const collision = this.events.find(
        (e) =>
          e.id !== prev.id &&
          e.annualScheduleId === prev.annualScheduleId &&
          e.dedupFingerprint === nextFingerprint &&
          e.activeKey === true,
      );
      if (collision) {
        throw Object.assign(new Error('Unique constraint failed'), {
          code: 'P2002',
        });
      }
    }

    const nextDirectiveId = input.directiveId ?? prev.directiveId;
    const directive = this.directives.get(nextDirectiveId)!;
    const nextSpaceId =
      input.spaceId !== undefined ? input.spaceId : prev.spaceId;
    const space =
      nextSpaceId !== null ? await this.findSpaceById(scope, nextSpaceId) : null;
    const nextMemberId =
      input.responsibleMemberId !== undefined
        ? input.responsibleMemberId
        : prev.responsibleMemberId;
    const member =
      nextMemberId !== null ? this.members.get(nextMemberId) : undefined;

    const updated: ScopedEvent = {
      ...prev,
      ...input,
      directiveId: directive.id,
      directiveName: directive.name,
      directiveKind: directive.kind,
      spaceId: nextSpaceId,
      spaceName: space?.name ?? null,
      spaceColorToken: space?.colorToken ?? null,
      spaceIsExclusive: space?.isExclusive ?? false,
      responsibleMemberId: nextMemberId,
      responsibleMemberName: member?.fullName ?? null,
      activeKey: nextActiveKey,
      dedupFingerprint: nextFingerprint,
    };
    this.events[idx] = updated;
    return this.findEventById(scope, eventId);
  }

  async listEventRevisions(
    scope: TenantScope,
    eventId: number,
  ): Promise<ScheduleEventRevisionData[]> {
    return this.revisions
      .filter((r) => this.matchesScope(r, scope) && r.scheduleEventId === eventId)
      .sort((a, b) => b.revisionNumber - a.revisionNumber);
  }

  async createEventRevision(
    scope: TenantScope,
    input: CreateEventRevisionRecord,
  ): Promise<ScheduleEventRevisionData> {
    const rev: ScopedRevision = {
      id: this.nextId++,
      denominationId: scope.denominationId,
      congregationId: scope.requireCongregationId(),
      scheduleEventId: input.scheduleEventId,
      revisionNumber: input.revisionNumber,
      previousStartsOn: input.previousStartsOn,
      previousEndsOn: input.previousEndsOn,
      previousStartMinute: input.previousStartMinute,
      previousEndMinute: input.previousEndMinute,
      previousSpaceId: input.previousSpaceId,
      previousSpaceName:
        input.previousSpaceId !== null
          ? (this.spaces.find((s) => s.id === input.previousSpaceId)?.name ??
            null)
          : null,
      newStartsOn: input.newStartsOn,
      newEndsOn: input.newEndsOn,
      newStartMinute: input.newStartMinute,
      newEndMinute: input.newEndMinute,
      newSpaceId: input.newSpaceId,
      newSpaceName:
        input.newSpaceId !== null
          ? (this.spaces.find((s) => s.id === input.newSpaceId)?.name ?? null)
          : null,
      reason: input.reason,
      changedByName: input.changedById !== null ? 'Secretaría' : null,
      changedAt: this.clock.now().toISOString(),
    };
    this.revisions.push(rev);
    return rev;
  }
}
