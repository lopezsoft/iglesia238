import { Injectable } from '@nestjs/common';
import {
  decimalToNumberOrNull,
  parseIsoDate,
  toIsoDate,
  toIsoDateOrNull,
  toIsoDateTime,
  toIsoDateTimeOrNull,
} from '../../../common/mappers/value-mappers.js';
import type { Transaction } from '../../../common/persistence/transaction.js';
import { TenantScope } from '../../../common/tenancy/tenant-scope.js';
import { TenantScopedRepository } from '../../../common/tenancy/tenant-scoped.repository.js';
import { clientOf } from '../../../infrastructure/prisma/prisma-transaction.js';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service.js';
import type { Prisma } from '../../../generated/prisma/client.js';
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
  AnnualScheduleData,
  AnnualScheduleStatusValue,
  CongregationSpaceData,
  DirectiveWorkPlanCounts,
  DirectiveWorkPlanDetail,
  DirectiveWorkPlanSummary,
  ProposedCalendarItem,
  ScheduleDecisionLogData,
  ScheduleEventData,
  ScheduleEventRevisionData,
  WorkPlanDeliveryChannelValue,
  WorkPlanItemData,
  WorkPlanStatusValue,
} from '../domain/planning.models.js';

const SPACE_SELECT = {
  id: true,
  name: true,
  capacity: true,
  colorToken: true,
  isExclusive: true,
  isActive: true,
} satisfies Prisma.CongregationSpaceSelect;

const SCHEDULE_SELECT = {
  id: true,
  year: true,
  status: true,
  approvalActaRef: true,
  approvedAt: true,
  approvedBy: { select: { displayName: true } },
  publishedAt: true,
  closedAt: true,
  notes: true,
} satisfies Prisma.AnnualScheduleSelect;

const ITEM_SELECT = {
  id: true,
  workPlanId: true,
  title: true,
  description: true,
  category: true,
  scope: true,
  proposedStartsOn: true,
  proposedEndsOn: true,
  isAllDay: true,
  startMinute: true,
  endMinute: true,
  preferredSpaceId: true,
  preferredSpace: { select: { name: true } },
  estimatedBudget: true,
  budgetLineId: true,
  status: true,
  decisionComment: true,
  decidedAt: true,
  displayOrder: true,
  scheduledEvents: {
    where: { status: { not: 'CANCELLED' } },
    select: { id: true },
  },
} satisfies Prisma.WorkPlanItemSelect;

const WORK_PLAN_SUMMARY_SELECT = {
  id: true,
  annualScheduleId: true,
  annualSchedule: { select: { year: true } },
  directiveId: true,
  directive: { select: { name: true, kind: true } },
  directiveTermId: true,
  objective: true,
  status: true,
  receivedOn: true,
  receivedChannel: true,
  presenterLabel: true,
  loadedBy: { select: { displayName: true } },
  submittedForReviewAt: true,
  reviewActaRef: true,
  reviewSummary: true,
  reviewedAt: true,
  items: { select: { status: true } },
} satisfies Prisma.DirectiveWorkPlanSelect;

const WORK_PLAN_DETAIL_SELECT = {
  id: true,
  annualScheduleId: true,
  annualSchedule: { select: { year: true } },
  directiveId: true,
  directive: { select: { name: true, kind: true } },
  directiveTermId: true,
  objective: true,
  status: true,
  receivedOn: true,
  receivedChannel: true,
  presenterLabel: true,
  loadedBy: { select: { displayName: true } },
  submittedForReviewAt: true,
  reviewActaRef: true,
  reviewSummary: true,
  reviewedAt: true,
  items: {
    select: ITEM_SELECT,
    orderBy: [{ displayOrder: 'asc' }, { id: 'asc' }],
  },
  decisions: {
    select: {
      id: true,
      workPlanId: true,
      workPlanItemId: true,
      decision: true,
      actaReference: true,
      comment: true,
      decidedBy: { select: { displayName: true } },
      decidedAt: true,
    },
    orderBy: [{ decidedAt: 'desc' }, { id: 'desc' }],
  },
} satisfies Prisma.DirectiveWorkPlanSelect;

const EVENT_SELECT = {
  id: true,
  annualScheduleId: true,
  annualSchedule: { select: { year: true } },
  directiveId: true,
  directive: { select: { name: true, kind: true } },
  workPlanItemId: true,
  seriesGroupId: true,
  title: true,
  normalizedTitle: true,
  description: true,
  category: true,
  scope: true,
  startsOn: true,
  endsOn: true,
  isAllDay: true,
  startMinute: true,
  endMinute: true,
  spaceId: true,
  space: { select: { name: true, colorToken: true, isExclusive: true } },
  externalLocation: true,
  responsibleMemberId: true,
  responsibleMember: {
    select: {
      person: {
        select: {
          fullName: true,
          firstName: true,
          lastName: true,
        },
      },
    },
  },
  budgetLineId: true,
  attendanceSessionId: true,
  status: true,
  hasWarnings: true,
  warningsAcknowledged: true,
  conflictNote: true,
  _count: { select: { revisions: true } },
} satisfies Prisma.ScheduleEventSelect;

const REVISION_SELECT = {
  id: true,
  revisionNumber: true,
  previousStartsOn: true,
  previousEndsOn: true,
  previousStartMinute: true,
  previousEndMinute: true,
  previousSpaceId: true,
  newStartsOn: true,
  newEndsOn: true,
  newStartMinute: true,
  newEndMinute: true,
  newSpaceId: true,
  reason: true,
  changedBy: { select: { displayName: true } },
  changedAt: true,
} satisfies Prisma.ScheduleEventRevisionSelect;

function toSpace(
  row: Prisma.CongregationSpaceGetPayload<{ select: typeof SPACE_SELECT }>,
): CongregationSpaceData {
  return {
    id: row.id,
    name: row.name,
    capacity: row.capacity,
    colorToken: row.colorToken,
    isExclusive: row.isExclusive,
    isActive: row.isActive,
  };
}

function toSchedule(
  row: Prisma.AnnualScheduleGetPayload<{ select: typeof SCHEDULE_SELECT }>,
): AnnualScheduleData {
  return {
    id: row.id,
    year: row.year,
    status: row.status,
    approvalActaRef: row.approvalActaRef,
    approvedAt: toIsoDateTimeOrNull(row.approvedAt),
    approvedByName: row.approvedBy?.displayName ?? null,
    publishedAt: toIsoDateTimeOrNull(row.publishedAt),
    closedAt: toIsoDateTimeOrNull(row.closedAt),
    notes: row.notes,
  };
}

function toItem(
  row: Prisma.WorkPlanItemGetPayload<{ select: typeof ITEM_SELECT }>,
): WorkPlanItemData {
  return {
    id: row.id,
    workPlanId: row.workPlanId,
    title: row.title,
    description: row.description,
    category: row.category,
    scope: row.scope,
    proposedStartsOn: toIsoDate(row.proposedStartsOn),
    proposedEndsOn: toIsoDate(row.proposedEndsOn),
    isAllDay: row.isAllDay,
    startMinute: row.startMinute,
    endMinute: row.endMinute,
    preferredSpaceId: row.preferredSpaceId,
    preferredSpaceName: row.preferredSpace?.name ?? null,
    estimatedBudget: decimalToNumberOrNull(row.estimatedBudget),
    budgetLineId: row.budgetLineId,
    status: row.status,
    decisionComment: row.decisionComment,
    decidedAt: toIsoDateTimeOrNull(row.decidedAt),
    displayOrder: row.displayOrder,
    scheduledEventIds: row.scheduledEvents.map((e) => e.id),
  };
}

function summarizeItemStatuses(
  items: readonly { status: string }[],
): DirectiveWorkPlanCounts {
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

function toWorkPlanSummary(
  row: Prisma.DirectiveWorkPlanGetPayload<{
    select: typeof WORK_PLAN_SUMMARY_SELECT;
  }>,
): DirectiveWorkPlanSummary {
  return {
    id: row.id,
    annualScheduleId: row.annualScheduleId,
    year: row.annualSchedule.year,
    directiveId: row.directiveId,
    directiveName: row.directive.name,
    directiveKind: row.directive.kind,
    directiveTermId: row.directiveTermId,
    objective: row.objective,
    status: row.status,
    receivedOn: toIsoDateOrNull(row.receivedOn),
    receivedChannel: row.receivedChannel,
    presenterLabel: row.presenterLabel,
    loadedByName: row.loadedBy?.displayName ?? null,
    submittedForReviewAt: toIsoDateTimeOrNull(row.submittedForReviewAt),
    reviewActaRef: row.reviewActaRef,
    reviewSummary: row.reviewSummary,
    reviewedAt: toIsoDateTimeOrNull(row.reviewedAt),
    counts: summarizeItemStatuses(row.items),
  };
}

function toWorkPlanDetail(
  row: Prisma.DirectiveWorkPlanGetPayload<{
    select: typeof WORK_PLAN_DETAIL_SELECT;
  }>,
): DirectiveWorkPlanDetail {
  return {
    id: row.id,
    annualScheduleId: row.annualScheduleId,
    year: row.annualSchedule.year,
    directiveId: row.directiveId,
    directiveName: row.directive.name,
    directiveKind: row.directive.kind,
    directiveTermId: row.directiveTermId,
    objective: row.objective,
    status: row.status,
    receivedOn: toIsoDateOrNull(row.receivedOn),
    receivedChannel: row.receivedChannel,
    presenterLabel: row.presenterLabel,
    loadedByName: row.loadedBy?.displayName ?? null,
    submittedForReviewAt: toIsoDateTimeOrNull(row.submittedForReviewAt),
    reviewActaRef: row.reviewActaRef,
    reviewSummary: row.reviewSummary,
    reviewedAt: toIsoDateTimeOrNull(row.reviewedAt),
    counts: summarizeItemStatuses(row.items),
    items: row.items.map(toItem),
    decisions: row.decisions.map(
      (d): ScheduleDecisionLogData => ({
        id: d.id,
        workPlanId: d.workPlanId,
        workPlanItemId: d.workPlanItemId,
        decision: d.decision,
        actaReference: d.actaReference,
        comment: d.comment,
        decidedByName: d.decidedBy?.displayName ?? null,
        decidedAt: toIsoDateTime(d.decidedAt),
      }),
    ),
  };
}

function toEvent(
  row: Prisma.ScheduleEventGetPayload<{ select: typeof EVENT_SELECT }>,
): ScheduleEventData {
  const person = row.responsibleMember?.person;
  const responsibleName = person
    ? person.fullName ||
      `${person.firstName ?? ''} ${person.lastName ?? ''}`.trim() ||
      null
    : null;
  return {
    id: row.id,
    annualScheduleId: row.annualScheduleId,
    year: row.annualSchedule.year,
    directiveId: row.directiveId,
    directiveName: row.directive.name,
    directiveKind: row.directive.kind,
    workPlanItemId: row.workPlanItemId,
    seriesGroupId: row.seriesGroupId,
    title: row.title,
    normalizedTitle: row.normalizedTitle,
    description: row.description,
    category: row.category,
    scope: row.scope,
    startsOn: toIsoDate(row.startsOn),
    endsOn: toIsoDate(row.endsOn),
    isAllDay: row.isAllDay,
    startMinute: row.startMinute,
    endMinute: row.endMinute,
    spaceId: row.spaceId,
    spaceName: row.space?.name ?? null,
    spaceColorToken: row.space?.colorToken ?? null,
    spaceIsExclusive: row.space?.isExclusive ?? false,
    externalLocation: row.externalLocation,
    responsibleMemberId: row.responsibleMemberId,
    responsibleMemberName: responsibleName,
    budgetLineId: row.budgetLineId,
    attendanceSessionId: row.attendanceSessionId,
    status: row.status,
    hasWarnings: row.hasWarnings,
    warningsAcknowledged: row.warningsAcknowledged,
    conflictNote: row.conflictNote,
    revisionCount: row._count.revisions,
  };
}

@Injectable()
export class PrismaPlanningRepository
  extends TenantScopedRepository
  implements PlanningReader, PlanningWriter
{
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async listAvailableYears(scope: TenantScope): Promise<number[]> {
    const rows = await this.prisma.annualSchedule.findMany({
      where: this.scoped(scope, {}),
      select: { year: true },
      orderBy: { year: 'desc' },
    });
    return rows.map((r) => r.year);
  }

  async findScheduleByYear(
    scope: TenantScope,
    year: number,
    tx?: Transaction,
  ): Promise<AnnualScheduleData | null> {
    const row = await clientOf(this.prisma, tx).annualSchedule.findFirst({
      where: this.scoped(scope, { year }),
      select: SCHEDULE_SELECT,
    });
    return row ? toSchedule(row) : null;
  }

  async findScheduleById(
    scope: TenantScope,
    scheduleId: number,
    tx?: Transaction,
  ): Promise<AnnualScheduleData | null> {
    const row = await clientOf(this.prisma, tx).annualSchedule.findFirst({
      where: this.scoped(scope, { id: scheduleId }),
      select: SCHEDULE_SELECT,
    });
    return row ? toSchedule(row) : null;
  }

  async ensureScheduleForYear(
    scope: TenantScope,
    year: number,
    tx: Transaction,
  ): Promise<AnnualScheduleData> {
    const existing = await this.findScheduleByYear(scope, year, tx);
    if (existing) {
      return existing;
    }
    const created = await clientOf(this.prisma, tx).annualSchedule.create({
      data: {
        denominationId: scope.denominationId,
        congregationId: scope.requireCongregationId(),
        year,
        status: 'DRAFT',
      },
      select: SCHEDULE_SELECT,
    });
    return toSchedule(created);
  }

  async lockScheduleForUpdate(
    scope: TenantScope,
    scheduleId: number,
    tx: Transaction,
  ): Promise<AnnualScheduleData | null> {
    const client = clientOf(this.prisma, tx);
    const congregationId = scope.requireCongregationId();
    const locked = await client.$queryRaw<{ id: number }[]>`
      SELECT id FROM annual_schedules
      WHERE id = ${scheduleId}
        AND denomination_id = ${scope.denominationId}
        AND congregation_id = ${congregationId}
      FOR UPDATE`;
    if (locked.length === 0) {
      return null;
    }
    return this.findScheduleById(scope, scheduleId, tx);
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
    tx: Transaction,
  ): Promise<AnnualScheduleData | null> {
    const client = clientOf(this.prisma, tx);
    const where = this.scoped(scope, { id: scheduleId });
    const changed = await client.annualSchedule.updateMany({
      where,
      data: {
        status: input.status,
        ...(input.approvalActaRef !== undefined
          ? { approvalActaRef: input.approvalActaRef }
          : {}),
        ...(input.approvedAt !== undefined ? { approvedAt: input.approvedAt } : {}),
        ...(input.approvedById !== undefined
          ? { approvedById: input.approvedById }
          : {}),
        ...(input.publishedAt !== undefined
          ? { publishedAt: input.publishedAt }
          : {}),
        ...(input.closedAt !== undefined ? { closedAt: input.closedAt } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
      },
    });
    if (changed.count === 0) {
      return null;
    }
    return this.findScheduleById(scope, scheduleId, tx);
  }

  async listSpaces(
    scope: TenantScope,
    tx?: Transaction,
  ): Promise<CongregationSpaceData[]> {
    const rows = await clientOf(this.prisma, tx).congregationSpace.findMany({
      where: this.scoped(scope, {}),
      select: SPACE_SELECT,
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
    });
    return rows.map(toSpace);
  }

  async findSpaceById(
    scope: TenantScope,
    spaceId: number,
    tx?: Transaction,
  ): Promise<CongregationSpaceData | null> {
    const row = await clientOf(this.prisma, tx).congregationSpace.findFirst({
      where: this.scoped(scope, { id: spaceId }),
      select: SPACE_SELECT,
    });
    return row ? toSpace(row) : null;
  }

  async findSpaceByName(
    scope: TenantScope,
    name: string,
    excludeId?: number,
    tx?: Transaction,
  ): Promise<CongregationSpaceData | null> {
    const row = await clientOf(this.prisma, tx).congregationSpace.findFirst({
      where: this.scoped(scope, {
        name,
        ...(excludeId !== undefined ? { id: { not: excludeId } } : {}),
      }),
      select: SPACE_SELECT,
    });
    return row ? toSpace(row) : null;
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
    tx: Transaction,
  ): Promise<CongregationSpaceData> {
    const row = await clientOf(this.prisma, tx).congregationSpace.create({
      data: {
        denominationId: scope.denominationId,
        congregationId: scope.requireCongregationId(),
        name: input.name,
        capacity: input.capacity,
        colorToken: input.colorToken,
        isExclusive: input.isExclusive,
        isActive: input.isActive,
      },
      select: SPACE_SELECT,
    });
    return toSpace(row);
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
    tx: Transaction,
  ): Promise<CongregationSpaceData | null> {
    const client = clientOf(this.prisma, tx);
    const where = this.scoped(scope, { id: spaceId });
    const changed = await client.congregationSpace.updateMany({
      where,
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.capacity !== undefined ? { capacity: input.capacity } : {}),
        ...(input.colorToken !== undefined
          ? { colorToken: input.colorToken }
          : {}),
        ...(input.isExclusive !== undefined
          ? { isExclusive: input.isExclusive }
          : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
    });
    if (changed.count === 0) {
      return null;
    }
    return this.findSpaceById(scope, spaceId, tx);
  }

  async listWorkPlanSummariesByYear(
    scope: TenantScope,
    year: number,
    tx?: Transaction,
  ): Promise<DirectiveWorkPlanSummary[]> {
    const rows = await clientOf(this.prisma, tx).directiveWorkPlan.findMany({
      where: this.scoped(scope, { annualSchedule: { year } }),
      select: WORK_PLAN_SUMMARY_SELECT,
      orderBy: [{ directive: { name: 'asc' } }, { id: 'asc' }],
    });
    return rows.map(toWorkPlanSummary);
  }

  async findWorkPlanById(
    scope: TenantScope,
    workPlanId: number,
    tx?: Transaction,
  ): Promise<DirectiveWorkPlanDetail | null> {
    const row = await clientOf(this.prisma, tx).directiveWorkPlan.findFirst({
      where: this.scoped(scope, { id: workPlanId }),
      select: WORK_PLAN_DETAIL_SELECT,
    });
    return row ? toWorkPlanDetail(row) : null;
  }

  async findWorkPlanByScheduleAndDirective(
    scope: TenantScope,
    annualScheduleId: number,
    directiveId: number,
    tx?: Transaction,
  ): Promise<DirectiveWorkPlanDetail | null> {
    const row = await clientOf(this.prisma, tx).directiveWorkPlan.findFirst({
      where: this.scoped(scope, { annualScheduleId, directiveId }),
      select: WORK_PLAN_DETAIL_SELECT,
    });
    return row ? toWorkPlanDetail(row) : null;
  }

  async findWorkPlanItemById(
    scope: TenantScope,
    itemId: number,
    tx?: Transaction,
  ): Promise<{
    item: WorkPlanItemData;
    workPlan: DirectiveWorkPlanSummary;
  } | null> {
    const row = await clientOf(this.prisma, tx).workPlanItem.findFirst({
      where: this.scoped(scope, { id: itemId }),
      select: {
        ...ITEM_SELECT,
        workPlan: { select: WORK_PLAN_SUMMARY_SELECT },
      },
    });
    if (!row) {
      return null;
    }
    return {
      item: toItem(row),
      workPlan: toWorkPlanSummary(row.workPlan),
    };
  }

  async listPendingPlanItemsByYear(
    scope: TenantScope,
    year: number,
    tx?: Transaction,
  ): Promise<ProposedCalendarItem[]> {
    const where: Prisma.WorkPlanItemWhereInput = {
      workPlan: { annualSchedule: { year } },
      status: { in: ['PROPOSED', 'ADJUSTMENT_REQUESTED', 'APPROVED'] },
    };
    const rows = await clientOf(this.prisma, tx).workPlanItem.findMany({
      where: this.scoped(scope, where),
      select: {
        id: true,
        workPlanId: true,
        title: true,
        category: true,
        scope: true,
        proposedStartsOn: true,
        proposedEndsOn: true,
        isAllDay: true,
        startMinute: true,
        endMinute: true,
        preferredSpaceId: true,
        preferredSpace: { select: { name: true } },
        status: true,
        workPlan: {
          select: {
            directiveId: true,
            directive: { select: { name: true } },
            status: true,
          },
        },
      },
      orderBy: [{ proposedStartsOn: 'asc' }, { id: 'asc' }],
    });

    return rows.map((r) => ({
      itemId: r.id,
      workPlanId: r.workPlanId,
      directiveId: r.workPlan.directiveId,
      directiveName: r.workPlan.directive.name,
      workPlanStatus: r.workPlan.status,
      itemStatus: r.status,
      title: r.title,
      category: r.category,
      scope: r.scope,
      startsOn: toIsoDate(r.proposedStartsOn),
      endsOn: toIsoDate(r.proposedEndsOn),
      isAllDay: r.isAllDay,
      startMinute: r.startMinute,
      endMinute: r.endMinute,
      preferredSpaceId: r.preferredSpaceId,
      preferredSpaceName: r.preferredSpace?.name ?? null,
    }));
  }

  async listReviewQueuePlans(
    scope: TenantScope,
    year: number,
    tx?: Transaction,
  ): Promise<DirectiveWorkPlanDetail[]> {
    const where: Prisma.DirectiveWorkPlanWhereInput = {
      annualSchedule: { year },
      status: { in: ['PENDING_REVIEW', 'UNDER_REVIEW'] },
    };
    const rows = await clientOf(this.prisma, tx).directiveWorkPlan.findMany({
      where: this.scoped(scope, where),
      select: WORK_PLAN_DETAIL_SELECT,
      orderBy: [{ submittedForReviewAt: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toWorkPlanDetail);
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
    tx: Transaction,
  ): Promise<{ plan: DirectiveWorkPlanSummary; created: boolean }> {
    const client = clientOf(this.prisma, tx);
    const congregationId = scope.requireCongregationId();
    const existing = await client.directiveWorkPlan.findFirst({
      where: this.scoped(scope, {
        annualScheduleId: input.annualScheduleId,
        directiveId: input.directiveId,
      }),
      select: { id: true },
    });

    const receivedOnDate = input.receivedOn
      ? parseIsoDate(input.receivedOn)
      : null;

    if (!existing) {
      const created = await client.directiveWorkPlan.create({
        data: {
          denominationId: scope.denominationId,
          congregationId,
          annualScheduleId: input.annualScheduleId,
          directiveId: input.directiveId,
          directiveTermId: input.directiveTermId,
          objective: input.objective,
          status: 'DRAFT',
          receivedOn: receivedOnDate,
          receivedChannel: input.receivedChannel,
          presenterLabel: input.presenterLabel,
          loadedById: input.loadedById,
        },
        select: WORK_PLAN_SUMMARY_SELECT,
      });
      return { plan: toWorkPlanSummary(created), created: true };
    }

    await client.directiveWorkPlan.updateMany({
      where: this.scoped(scope, { id: existing.id }),
      data: {
        directiveTermId: input.directiveTermId,
        objective: input.objective,
        receivedOn: receivedOnDate,
        receivedChannel: input.receivedChannel,
        presenterLabel: input.presenterLabel,
        loadedById: input.loadedById,
      },
    });
    const updated = await client.directiveWorkPlan.findFirst({
      where: this.scoped(scope, { id: existing.id }),
      select: WORK_PLAN_SUMMARY_SELECT,
    });
    return { plan: toWorkPlanSummary(updated!), created: false };
  }

  async createWorkPlanItem(
    scope: TenantScope,
    workPlanId: number,
    input: CreateWorkPlanItemRecord,
    tx: Transaction,
  ): Promise<WorkPlanItemData> {
    const row = await clientOf(this.prisma, tx).workPlanItem.create({
      data: {
        denominationId: scope.denominationId,
        congregationId: scope.requireCongregationId(),
        workPlanId,
        title: input.title,
        description: input.description,
        category: input.category,
        scope: input.scope,
        proposedStartsOn: parseIsoDate(input.proposedStartsOn),
        proposedEndsOn: parseIsoDate(input.proposedEndsOn),
        isAllDay: input.isAllDay,
        startMinute: input.startMinute,
        endMinute: input.endMinute,
        preferredSpaceId: input.preferredSpaceId,
        estimatedBudget: input.estimatedBudget,
        budgetLineId: input.budgetLineId,
        displayOrder: input.displayOrder,
        status: 'PROPOSED',
      },
      select: ITEM_SELECT,
    });
    return toItem(row);
  }

  async updateWorkPlanItem(
    scope: TenantScope,
    itemId: number,
    input: UpdateWorkPlanItemRecord,
    tx: Transaction,
  ): Promise<WorkPlanItemData | null> {
    const client = clientOf(this.prisma, tx);
    const where = this.scoped(scope, { id: itemId });
    const changed = await client.workPlanItem.updateMany({
      where,
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined
          ? { description: input.description }
          : {}),
        ...(input.category !== undefined ? { category: input.category } : {}),
        ...(input.scope !== undefined ? { scope: input.scope } : {}),
        ...(input.proposedStartsOn !== undefined
          ? { proposedStartsOn: parseIsoDate(input.proposedStartsOn) }
          : {}),
        ...(input.proposedEndsOn !== undefined
          ? { proposedEndsOn: parseIsoDate(input.proposedEndsOn) }
          : {}),
        ...(input.isAllDay !== undefined ? { isAllDay: input.isAllDay } : {}),
        ...(input.startMinute !== undefined
          ? { startMinute: input.startMinute }
          : {}),
        ...(input.endMinute !== undefined ? { endMinute: input.endMinute } : {}),
        ...(input.preferredSpaceId !== undefined
          ? { preferredSpaceId: input.preferredSpaceId }
          : {}),
        ...(input.estimatedBudget !== undefined
          ? { estimatedBudget: input.estimatedBudget }
          : {}),
        ...(input.budgetLineId !== undefined
          ? { budgetLineId: input.budgetLineId }
          : {}),
        ...(input.displayOrder !== undefined
          ? { displayOrder: input.displayOrder }
          : {}),
      },
    });
    if (changed.count === 0) {
      return null;
    }
    const row = await client.workPlanItem.findFirst({
      where,
      select: ITEM_SELECT,
    });
    return row ? toItem(row) : null;
  }

  async deleteWorkPlanItem(
    scope: TenantScope,
    itemId: number,
    tx: Transaction,
  ): Promise<boolean> {
    const removed = await clientOf(this.prisma, tx).workPlanItem.deleteMany({
      where: this.scoped(scope, { id: itemId }),
    });
    return removed.count > 0;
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
    tx: Transaction,
  ): Promise<void> {
    await clientOf(this.prisma, tx).directiveWorkPlan.updateMany({
      where: this.scoped(scope, { id: workPlanId }),
      data: {
        status: input.status,
        ...(input.submittedForReviewAt !== undefined
          ? { submittedForReviewAt: input.submittedForReviewAt }
          : {}),
        ...(input.reviewActaRef !== undefined
          ? { reviewActaRef: input.reviewActaRef }
          : {}),
        ...(input.reviewSummary !== undefined
          ? { reviewSummary: input.reviewSummary }
          : {}),
        ...(input.reviewedAt !== undefined
          ? { reviewedAt: input.reviewedAt }
          : {}),
      },
    });
  }

  async updateWorkPlanItemDecision(
    scope: TenantScope,
    itemId: number,
    input: {
      readonly status: import('../domain/planning.models.js').WorkPlanItemStatusValue;
      readonly decisionComment: string | null;
      readonly decidedById: number | null;
      readonly decidedAt: Date;
    },
    tx: Transaction,
  ): Promise<void> {
    await clientOf(this.prisma, tx).workPlanItem.updateMany({
      where: this.scoped(scope, { id: itemId }),
      data: {
        status: input.status,
        decisionComment: input.decisionComment,
        decidedById: input.decidedById,
        decidedAt: input.decidedAt,
      },
    });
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
    tx: Transaction,
  ): Promise<ScheduleDecisionLogData> {
    const row = await clientOf(this.prisma, tx).scheduleDecisionLog.create({
      data: {
        denominationId: scope.denominationId,
        congregationId: scope.requireCongregationId(),
        workPlanId: input.workPlanId,
        workPlanItemId: input.workPlanItemId,
        decision: input.decision,
        actaReference: input.actaReference,
        comment: input.comment,
        decidedById: input.decidedById,
      },
      select: {
        id: true,
        workPlanId: true,
        workPlanItemId: true,
        decision: true,
        actaReference: true,
        comment: true,
        decidedBy: { select: { displayName: true } },
        decidedAt: true,
      },
    });
    return {
      id: row.id,
      workPlanId: row.workPlanId,
      workPlanItemId: row.workPlanItemId,
      decision: row.decision,
      actaReference: row.actaReference,
      comment: row.comment,
      decidedByName: row.decidedBy?.displayName ?? null,
      decidedAt: toIsoDateTime(row.decidedAt),
    };
  }

  async listEvents(
    scope: TenantScope,
    filters: ListEventsFilter,
    tx?: Transaction,
  ): Promise<ScheduleEventData[]> {
    const fromDate = filters.from ? parseIsoDate(filters.from) : null;
    const toDate = filters.to ? parseIsoDate(filters.to) : null;
    const where: Prisma.ScheduleEventWhereInput = {
      annualSchedule: { year: filters.year },
      ...(filters.directiveId !== undefined
        ? { directiveId: filters.directiveId }
        : {}),
      ...(filters.spaceId !== undefined ? { spaceId: filters.spaceId } : {}),
      ...(filters.status !== undefined
        ? { status: filters.status }
        : !filters.includeCancelled
          ? { status: { not: 'CANCELLED' } }
          : {}),
      ...(fromDate ? { endsOn: { gte: fromDate } } : {}),
      ...(toDate ? { startsOn: { lte: toDate } } : {}),
    };

    const rows = await clientOf(this.prisma, tx).scheduleEvent.findMany({
      where: this.scoped(scope, where),
      select: EVENT_SELECT,
      orderBy: [{ startsOn: 'asc' }, { startMinute: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toEvent);
  }

  async findEventById(
    scope: TenantScope,
    eventId: number,
    tx?: Transaction,
  ): Promise<ScheduleEventData | null> {
    const row = await clientOf(this.prisma, tx).scheduleEvent.findFirst({
      where: this.scoped(scope, { id: eventId }),
      select: EVENT_SELECT,
    });
    return row ? toEvent(row) : null;
  }

  async createScheduleEvent(
    scope: TenantScope,
    input: CreateScheduleEventRecord,
    tx: Transaction,
  ): Promise<ScheduleEventData> {
    const row = await clientOf(this.prisma, tx).scheduleEvent.create({
      data: {
        denominationId: scope.denominationId,
        congregationId: scope.requireCongregationId(),
        annualScheduleId: input.annualScheduleId,
        directiveId: input.directiveId,
        workPlanItemId: input.workPlanItemId,
        seriesGroupId: input.seriesGroupId,
        title: input.title,
        normalizedTitle: input.normalizedTitle,
        description: input.description,
        category: input.category,
        scope: input.scope,
        startsOn: parseIsoDate(input.startsOn),
        endsOn: parseIsoDate(input.endsOn),
        isAllDay: input.isAllDay,
        startMinute: input.startMinute,
        endMinute: input.endMinute,
        spaceId: input.spaceId,
        externalLocation: input.externalLocation,
        responsibleMemberId: input.responsibleMemberId,
        budgetLineId: input.budgetLineId,
        status: input.status,
        hasWarnings: input.hasWarnings,
        warningsAcknowledged: input.warningsAcknowledged,
        conflictNote: input.conflictNote,
        activeKey: true,
        dedupFingerprint: input.dedupFingerprint,
        createdById: input.createdById,
      },
      select: EVENT_SELECT,
    });
    return toEvent(row);
  }

  async updateScheduleEvent(
    scope: TenantScope,
    eventId: number,
    input: UpdateScheduleEventRecord,
    tx: Transaction,
  ): Promise<ScheduleEventData | null> {
    const client = clientOf(this.prisma, tx);
    const where = this.scoped(scope, { id: eventId });
    const changed = await client.scheduleEvent.updateMany({
      where,
      data: {
        ...(input.directiveId !== undefined
          ? { directiveId: input.directiveId }
          : {}),
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.normalizedTitle !== undefined
          ? { normalizedTitle: input.normalizedTitle }
          : {}),
        ...(input.description !== undefined
          ? { description: input.description }
          : {}),
        ...(input.category !== undefined ? { category: input.category } : {}),
        ...(input.scope !== undefined ? { scope: input.scope } : {}),
        ...(input.startsOn !== undefined
          ? { startsOn: parseIsoDate(input.startsOn) }
          : {}),
        ...(input.endsOn !== undefined
          ? { endsOn: parseIsoDate(input.endsOn) }
          : {}),
        ...(input.isAllDay !== undefined ? { isAllDay: input.isAllDay } : {}),
        ...(input.startMinute !== undefined
          ? { startMinute: input.startMinute }
          : {}),
        ...(input.endMinute !== undefined ? { endMinute: input.endMinute } : {}),
        ...(input.spaceId !== undefined ? { spaceId: input.spaceId } : {}),
        ...(input.externalLocation !== undefined
          ? { externalLocation: input.externalLocation }
          : {}),
        ...(input.responsibleMemberId !== undefined
          ? { responsibleMemberId: input.responsibleMemberId }
          : {}),
        ...(input.budgetLineId !== undefined
          ? { budgetLineId: input.budgetLineId }
          : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.activeKey !== undefined ? { activeKey: input.activeKey } : {}),
        ...(input.hasWarnings !== undefined
          ? { hasWarnings: input.hasWarnings }
          : {}),
        ...(input.warningsAcknowledged !== undefined
          ? { warningsAcknowledged: input.warningsAcknowledged }
          : {}),
        ...(input.conflictNote !== undefined
          ? { conflictNote: input.conflictNote }
          : {}),
        ...(input.dedupFingerprint !== undefined
          ? { dedupFingerprint: input.dedupFingerprint }
          : {}),
      },
    });
    if (changed.count === 0) {
      return null;
    }
    return this.findEventById(scope, eventId, tx);
  }

  async listEventRevisions(
    scope: TenantScope,
    eventId: number,
    tx?: Transaction,
  ): Promise<ScheduleEventRevisionData[]> {
    const client = clientOf(this.prisma, tx);
    const [rows, spaces] = await Promise.all([
      client.scheduleEventRevision.findMany({
        where: this.scoped(scope, { scheduleEventId: eventId }),
        select: REVISION_SELECT,
        orderBy: { revisionNumber: 'desc' },
      }),
      client.congregationSpace.findMany({
        where: this.scoped(scope, {}),
        select: { id: true, name: true },
      }),
    ]);
    const spaceNameById = new Map(spaces.map((s) => [s.id, s.name]));

    return rows.map((r) => ({
      id: r.id,
      revisionNumber: r.revisionNumber,
      previousStartsOn: toIsoDate(r.previousStartsOn),
      previousEndsOn: toIsoDate(r.previousEndsOn),
      previousStartMinute: r.previousStartMinute,
      previousEndMinute: r.previousEndMinute,
      previousSpaceId: r.previousSpaceId,
      previousSpaceName:
        r.previousSpaceId !== null
          ? (spaceNameById.get(r.previousSpaceId) ?? null)
          : null,
      newStartsOn: toIsoDate(r.newStartsOn),
      newEndsOn: toIsoDate(r.newEndsOn),
      newStartMinute: r.newStartMinute,
      newEndMinute: r.newEndMinute,
      newSpaceId: r.newSpaceId,
      newSpaceName:
        r.newSpaceId !== null ? (spaceNameById.get(r.newSpaceId) ?? null) : null,
      reason: r.reason,
      changedByName: r.changedBy?.displayName ?? null,
      changedAt: toIsoDateTime(r.changedAt),
    }));
  }

  async createEventRevision(
    scope: TenantScope,
    input: CreateEventRevisionRecord,
    tx: Transaction,
  ): Promise<ScheduleEventRevisionData> {
    const client = clientOf(this.prisma, tx);
    const row = await client.scheduleEventRevision.create({
      data: {
        denominationId: scope.denominationId,
        congregationId: scope.requireCongregationId(),
        scheduleEventId: input.scheduleEventId,
        revisionNumber: input.revisionNumber,
        previousStartsOn: parseIsoDate(input.previousStartsOn),
        previousEndsOn: parseIsoDate(input.previousEndsOn),
        previousStartMinute: input.previousStartMinute,
        previousEndMinute: input.previousEndMinute,
        previousSpaceId: input.previousSpaceId,
        newStartsOn: parseIsoDate(input.newStartsOn),
        newEndsOn: parseIsoDate(input.newEndsOn),
        newStartMinute: input.newStartMinute,
        newEndMinute: input.newEndMinute,
        newSpaceId: input.newSpaceId,
        reason: input.reason,
        changedById: input.changedById,
      },
      select: REVISION_SELECT,
    });
    return {
      id: row.id,
      revisionNumber: row.revisionNumber,
      previousStartsOn: toIsoDate(row.previousStartsOn),
      previousEndsOn: toIsoDate(row.previousEndsOn),
      previousStartMinute: row.previousStartMinute,
      previousEndMinute: row.previousEndMinute,
      previousSpaceId: row.previousSpaceId,
      previousSpaceName: null,
      newStartsOn: toIsoDate(row.newStartsOn),
      newEndsOn: toIsoDate(row.newEndsOn),
      newStartMinute: row.newStartMinute,
      newEndMinute: row.newEndMinute,
      newSpaceId: row.newSpaceId,
      newSpaceName: null,
      reason: row.reason,
      changedByName: row.changedBy?.displayName ?? null,
      changedAt: toIsoDateTime(row.changedAt),
    };
  }
}
