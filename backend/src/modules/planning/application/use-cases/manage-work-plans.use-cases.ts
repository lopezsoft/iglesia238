import { Inject, Injectable } from '@nestjs/common';
import { requireCongregationScope } from '../../../../common/accounting/congregation-scope.js';
import { buildAuditChanges } from '../../../../common/audit/audit-changes.js';
import {
  AUDIT_RECORDER,
  type AuditRecorder,
} from '../../../../common/audit/audit-recorder.port.js';
import {
  BusinessRuleException,
  ConflictDomainException,
  InvalidInputException,
  NotFoundDomainException,
} from '../../../../common/errors/domain.exception.js';
import { isIsoDate } from '../../../../common/mappers/value-mappers.js';
import {
  TRANSACTION_RUNNER,
  type TransactionRunner,
} from '../../../../common/persistence/transaction.js';
import type { TenantContext } from '../../../../common/tenancy/tenant-context.js';
import {
  collapseSpaces,
  comparableText,
} from '../../../../common/text/comparable-text.js';
import { Clock } from '../../../../common/time/bogota-time.js';
import { toCsvDocument } from '../../../../common/export/csv-document.js';
import type {
  BatchItemsResult,
  DirectiveWorkPlanDetail,
  DirectiveWorkPlanSummary,
  ImportItemsResult,
  ImportRowError,
  ScheduleEventCategoryValue,
  ScheduleEventScopeValue,
  WorkPlanDeliveryChannelValue,
  WorkPlanItemData,
} from '../../domain/planning.models.js';
import {
  assertScheduleNotClosed,
  assertWorkPlanEditable,
  assertWorkPlanItemEditable,
  assertWorkPlanTransition,
} from '../../domain/schedule-state.policy.js';
import { normalizeAndAssertTimeWindow } from '../../domain/time-window.js';
import { parseWorkPlanCsv } from '../../domain/work-plan-csv.parser.js';
import {
  BUDGET_LOOKUP,
  GOVERNANCE_LOOKUP,
  type BudgetLookupPort,
  type GovernanceLookupPort,
} from '../ports/lookups.port.js';
import {
  PLANNING_READER,
  PLANNING_WRITER,
  type PlanningReader,
  type PlanningWriter,
} from '../ports/planning.repository.port.js';
import { ManageSpacesUseCases } from './manage-spaces.use-cases.js';
import {
  assertDateWithinScheduleYear,
  assertPlanningYear,
} from './planning-helpers.js';

export interface UpsertWorkPlanCommand {
  readonly year: number;
  readonly directiveId: number;
  readonly directiveTermId?: number | null;
  readonly receivedOn?: string | null;
  readonly receivedChannel?: WorkPlanDeliveryChannelValue | null;
  readonly presenterLabel?: string | null;
  readonly objective?: string | null;
}

export interface SaveWorkPlanItemCommand {
  readonly title: string;
  readonly description?: string | null;
  readonly category?: ScheduleEventCategoryValue;
  readonly scope?: ScheduleEventScopeValue;
  readonly proposedStartsOn: string;
  readonly proposedEndsOn: string;
  readonly isAllDay: boolean;
  readonly startMinute?: number | null;
  readonly endMinute?: number | null;
  readonly preferredSpaceId?: number | null;
  readonly estimatedBudget?: number | null;
  readonly budgetLineId?: number | null;
  readonly displayOrder?: number;
}

function itemFingerprint(item: {
  readonly title: string;
  readonly proposedStartsOn: string;
  readonly proposedEndsOn: string;
  readonly isAllDay: boolean;
  readonly startMinute: number | null;
  readonly endMinute: number | null;
}): string {
  const timeKey = item.isAllDay
    ? 'ALL'
    : `${item.startMinute ?? 0}-${item.endMinute ?? 1440}`;
  return `${comparableText(item.title)}|${item.proposedStartsOn}|${item.proposedEndsOn}|${timeKey}`;
}

@Injectable()
export class ManageWorkPlansUseCases {
  constructor(
    @Inject(PLANNING_READER) private readonly reader: PlanningReader,
    @Inject(PLANNING_WRITER) private readonly writer: PlanningWriter,
    @Inject(GOVERNANCE_LOOKUP)
    private readonly governance: GovernanceLookupPort,
    @Inject(BUDGET_LOOKUP) private readonly budgets: BudgetLookupPort,
    @Inject(TRANSACTION_RUNNER)
    private readonly transactions: TransactionRunner,
    @Inject(AUDIT_RECORDER) private readonly audit: AuditRecorder,
    private readonly spaces: ManageSpacesUseCases,
    private readonly clock: Clock,
  ) {}

  async list(
    tenant: TenantContext,
    requestedYear: number | null,
  ): Promise<DirectiveWorkPlanSummary[]> {
    const scope = requireCongregationScope(
      tenant,
      'consultar los planes de trabajo',
    );
    const year = requestedYear ?? Number(this.clock.today().slice(0, 4));
    assertPlanningYear(year);
    return this.reader.listWorkPlanSummariesByYear(scope, year);
  }

  async getDetail(
    tenant: TenantContext,
    workPlanId: number,
  ): Promise<DirectiveWorkPlanDetail> {
    const scope = requireCongregationScope(
      tenant,
      'consultar el detalle del plan de trabajo',
    );
    const detail = await this.reader.findWorkPlanById(scope, workPlanId);
    if (!detail) {
      throw new NotFoundDomainException(
        'El plan de trabajo no existe en esta sede.',
      );
    }
    return detail;
  }

  buildImportTemplateCsv(): { filename: string; content: string } {
    const headers = [
      'titulo',
      'fecha_inicio',
      'fecha_fin',
      'hora_inicio',
      'hora_fin',
      'todo_el_dia',
      'categoria',
      'alcance',
      'espacio',
      'presupuesto_estimado',
      'descripcion',
    ];
    const rows = [
      [
        'Culto Especial de Jóvenes',
        '2026-03-14',
        '2026-03-14',
        '18:00',
        '20:30',
        'NO',
        'Culto especial',
        'Toda la iglesia',
        'Templo Principal',
        250000,
        'Programa evangelístico con invitados locales',
      ],
      [
        'Retiro de Damas Dorcas',
        '2026-08-15',
        '2026-08-17',
        '',
        '',
        'SI',
        'Retiro',
        'Externo',
        '',
        1800000,
        'Campamento anual de tres días en finca campestre',
      ],
    ];
    return {
      filename: 'plantilla-plan-trabajo-directiva.csv',
      content: toCsvDocument(headers, rows),
    };
  }

  async upsertWorkPlan(
    tenant: TenantContext,
    command: UpsertWorkPlanCommand,
    ipAddress: string | null,
  ): Promise<DirectiveWorkPlanDetail> {
    const scope = requireCongregationScope(
      tenant,
      'cargar planes de trabajo de directivas',
    );
    assertPlanningYear(command.year);

    if (command.receivedOn && !isIsoDate(command.receivedOn)) {
      throw new InvalidInputException(
        'La fecha de recepción debe tener formato AAAA-MM-DD.',
      );
    }

    const directive = await this.governance.findDirective(
      scope,
      command.directiveId,
    );
    if (!directive) {
      throw new NotFoundDomainException(
        'La directiva o comité indicado no existe en esta sede.',
      );
    }
    if (!directive.isActive) {
      throw new BusinessRuleException(
        `La directiva «${directive.name}» está inactiva.`,
        'DIRECTIVE_INACTIVE',
      );
    }

    let termId: number | null =
      command.directiveTermId ?? directive.activeTermId;
    if (command.directiveTermId !== undefined && command.directiveTermId !== null) {
      const term = await this.governance.findDirectiveTerm(
        scope,
        directive.id,
        command.directiveTermId,
      );
      if (!term) {
        throw new NotFoundDomainException(
          'La vigencia de directiva indicada no existe en esta sede.',
        );
      }
      termId = term.id;
    }

    return this.transactions.run(async (tx) => {
      const schedule = await this.writer.ensureScheduleForYear(
        scope,
        command.year,
        tx,
      );
      if (schedule.id === null) {
        throw new Error('AnnualSchedule id expected');
      }
      const locked =
        (await this.writer.lockScheduleForUpdate(scope, schedule.id, tx)) ??
        schedule;
      assertScheduleNotClosed(locked.status);

      await this.spaces.ensureDefaultSpaceIfEmpty(
        scope,
        tenant.userId,
        ipAddress,
        tx,
      );

      const { plan, created } = await this.writer.upsertWorkPlan(
        scope,
        {
          annualScheduleId: schedule.id,
          directiveId: directive.id,
          directiveTermId: termId,
          objective: command.objective ? collapseSpaces(command.objective) : null,
          receivedOn: command.receivedOn ?? this.clock.today(),
          receivedChannel: command.receivedChannel ?? null,
          presenterLabel: command.presenterLabel
            ? collapseSpaces(command.presenterLabel)
            : null,
          loadedById: tenant.userId,
        },
        tx,
      );

      await this.audit.record(
        {
          action: 'WORK_PLAN_LOADED',
          entity: 'DirectiveWorkPlan',
          entityId: plan.id,
          actor: tenant,
          changes: buildAuditChanges(
            created ? null : { status: plan.status },
            {
              year: command.year,
              directiveId: directive.id,
              workPlanId: plan.id,
              receivedChannel: plan.receivedChannel,
              status: plan.status,
            },
            ['year', 'directiveId', 'workPlanId', 'receivedChannel', 'status'],
          ),
          ipAddress,
        },
        tx,
      );

      const detail = await this.reader.findWorkPlanById(scope, plan.id, tx);
      if (!detail) {
        throw new NotFoundDomainException('No se pudo leer el plan cargado.');
      }
      return detail;
    });
  }

  async addItem(
    tenant: TenantContext,
    workPlanId: number,
    command: SaveWorkPlanItemCommand,
    ipAddress: string | null,
  ): Promise<WorkPlanItemData> {
    const scope = requireCongregationScope(
      tenant,
      'cargar actividades en el plan de trabajo',
    );
    const title = collapseSpaces(command.title);
    if (!title) {
      throw new InvalidInputException('El título de la actividad es obligatorio.');
    }
    const window = normalizeAndAssertTimeWindow({
      startsOn: command.proposedStartsOn,
      endsOn: command.proposedEndsOn,
      isAllDay: command.isAllDay,
      startMinute: command.startMinute ?? null,
      endMinute: command.endMinute ?? null,
    });

    return this.transactions.run(async (tx) => {
      const plan = await this.loadLockedEditablePlan(scope, workPlanId, tx);
      assertDateWithinScheduleYear(
        window.startsOn,
        plan.year,
        'la actividad del plan',
      );
      await this.validateItemRefs(
        scope,
        command.preferredSpaceId ?? null,
        command.budgetLineId ?? null,
        tx,
      );

      const dupKey = itemFingerprint({
        title,
        proposedStartsOn: window.startsOn,
        proposedEndsOn: window.endsOn,
        isAllDay: window.isAllDay,
        startMinute: window.startMinute,
        endMinute: window.endMinute,
      });
      if (
        plan.items.some(
          (i) =>
            itemFingerprint({
              title: i.title,
              proposedStartsOn: i.proposedStartsOn,
              proposedEndsOn: i.proposedEndsOn,
              isAllDay: i.isAllDay,
              startMinute: i.startMinute,
              endMinute: i.endMinute,
            }) === dupKey,
        )
      ) {
        throw new ConflictDomainException(
          `La actividad «${title}» ya fue cargada en esa misma fecha y horario dentro de este plan.`,
          'DUPLICATE_PLAN_ITEM',
        );
      }

      const nextOrder =
        command.displayOrder ??
        (plan.items.length > 0
          ? Math.max(...plan.items.map((i) => i.displayOrder)) + 10
          : 10);

      const item = await this.writer.createWorkPlanItem(
        scope,
        plan.id,
        {
          title,
          description: command.description
            ? collapseSpaces(command.description)
            : null,
          category: command.category ?? 'OTHER',
          scope: command.scope ?? 'CONGREGATION_WIDE',
          proposedStartsOn: window.startsOn,
          proposedEndsOn: window.endsOn,
          isAllDay: window.isAllDay,
          startMinute: window.startMinute,
          endMinute: window.endMinute,
          preferredSpaceId: command.preferredSpaceId ?? null,
          estimatedBudget: command.estimatedBudget ?? null,
          budgetLineId: command.budgetLineId ?? null,
          displayOrder: nextOrder,
        },
        tx,
      );

      await this.audit.record(
        {
          action: 'WORK_PLAN_LOADED',
          entity: 'WorkPlanItem',
          entityId: item.id,
          actor: tenant,
          changes: buildAuditChanges(
            null,
            {
              year: plan.year,
              directiveId: plan.directiveId,
              workPlanId: plan.id,
              workPlanItemId: item.id,
              startsOn: item.proposedStartsOn,
              endsOn: item.proposedEndsOn,
            },
            [
              'year',
              'directiveId',
              'workPlanId',
              'workPlanItemId',
              'startsOn',
              'endsOn',
            ],
          ),
          ipAddress,
        },
        tx,
      );
      return item;
    });
  }

  async addItemsBatch(
    tenant: TenantContext,
    workPlanId: number,
    commands: readonly SaveWorkPlanItemCommand[],
    ipAddress: string | null,
  ): Promise<BatchItemsResult> {
    const scope = requireCongregationScope(
      tenant,
      'cargar actividades en lote',
    );
    if (commands.length === 0) {
      throw new InvalidInputException(
        'Incluye al menos una actividad para guardar en lote.',
      );
    }

    const prepared = commands.map((command) => {
      const title = collapseSpaces(command.title);
      if (!title) {
        throw new InvalidInputException(
          'Todas las filas deben tener título de actividad.',
        );
      }
      const window = normalizeAndAssertTimeWindow({
        startsOn: command.proposedStartsOn,
        endsOn: command.proposedEndsOn,
        isAllDay: command.isAllDay,
        startMinute: command.startMinute ?? null,
        endMinute: command.endMinute ?? null,
      });
      return { command, title, window };
    });

    return this.transactions.run(async (tx) => {
      const plan = await this.loadLockedEditablePlan(scope, workPlanId, tx);
      const seen = new Set<string>(plan.items.map(itemFingerprint));
      const spaceIds = new Set(
        (await this.reader.listSpaces(scope, tx))
          .filter((s) => s.isActive)
          .map((s) => s.id),
      );
      let nextOrder =
        plan.items.length > 0
          ? Math.max(...plan.items.map((i) => i.displayOrder)) + 10
          : 10;

      const createdItems: WorkPlanItemData[] = [];
      let skippedCount = 0;

      for (const entry of prepared) {
        assertDateWithinScheduleYear(
          entry.window.startsOn,
          plan.year,
          `«${entry.title}»`,
        );
        const spaceId = entry.command.preferredSpaceId ?? null;
        if (spaceId !== null && !spaceIds.has(spaceId)) {
          throw new NotFoundDomainException(
            `El espacio sugerido para «${entry.title}» no existe o está inactivo.`,
          );
        }
        const key = itemFingerprint({
          title: entry.title,
          proposedStartsOn: entry.window.startsOn,
          proposedEndsOn: entry.window.endsOn,
          isAllDay: entry.window.isAllDay,
          startMinute: entry.window.startMinute,
          endMinute: entry.window.endMinute,
        });
        if (seen.has(key)) {
          skippedCount++;
          continue;
        }
        seen.add(key);

        const created = await this.writer.createWorkPlanItem(
          scope,
          plan.id,
          {
            title: entry.title,
            description: entry.command.description
              ? collapseSpaces(entry.command.description)
              : null,
            category: entry.command.category ?? 'OTHER',
            scope: entry.command.scope ?? 'CONGREGATION_WIDE',
            proposedStartsOn: entry.window.startsOn,
            proposedEndsOn: entry.window.endsOn,
            isAllDay: entry.window.isAllDay,
            startMinute: entry.window.startMinute,
            endMinute: entry.window.endMinute,
            preferredSpaceId: spaceId,
            estimatedBudget: entry.command.estimatedBudget ?? null,
            budgetLineId: entry.command.budgetLineId ?? null,
            displayOrder: nextOrder,
          },
          tx,
        );
        nextOrder += 10;
        createdItems.push(created);
      }

      await this.audit.record(
        {
          action: 'WORK_PLAN_ITEMS_BATCH_LOADED',
          entity: 'DirectiveWorkPlan',
          entityId: plan.id,
          actor: tenant,
          changes: buildAuditChanges(
            null,
            {
              year: plan.year,
              directiveId: plan.directiveId,
              workPlanId: plan.id,
              createdCount: createdItems.length,
              skippedCount,
            },
            [
              'year',
              'directiveId',
              'workPlanId',
              'createdCount',
              'skippedCount',
            ],
          ),
          ipAddress,
        },
        tx,
      );

      return {
        createdCount: createdItems.length,
        skippedCount,
        items: createdItems,
      };
    });
  }

  async importItemsCsv(
    tenant: TenantContext,
    workPlanId: number,
    csvText: string,
    ipAddress: string | null,
  ): Promise<ImportItemsResult> {
    const scope = requireCongregationScope(
      tenant,
      'importar actividades del plan de trabajo',
    );
    const parsed = parseWorkPlanCsv(csvText);

    return this.transactions.run(async (tx) => {
      const plan = await this.loadLockedEditablePlan(scope, workPlanId, tx);
      const spaces = await this.reader.listSpaces(scope, tx);
      const activeSpaceByKey = new Map(
        spaces
          .filter((s) => s.isActive)
          .map((s) => [comparableText(s.name), s.id]),
      );

      const seen = new Set<string>(plan.items.map(itemFingerprint));
      const rowErrors: ImportRowError[] = [...parsed.rowErrors];
      const createdItems: WorkPlanItemData[] = [];
      let skippedCount = 0;
      let nextOrder =
        plan.items.length > 0
          ? Math.max(...plan.items.map((i) => i.displayOrder)) + 10
          : 10;

      for (const row of parsed.rows) {
        if (Number(row.proposedStartsOn.slice(0, 4)) !== plan.year) {
          rowErrors.push({
            rowNumber: row.rowNumber,
            title: row.title,
            message: `La fecha ${row.proposedStartsOn} no pertenece al año ${plan.year}.`,
          });
          continue;
        }

        const key = itemFingerprint({
          title: row.title,
          proposedStartsOn: row.proposedStartsOn,
          proposedEndsOn: row.proposedEndsOn,
          isAllDay: row.isAllDay,
          startMinute: row.startMinute,
          endMinute: row.endMinute,
        });
        if (seen.has(key)) {
          skippedCount++;
          continue;
        }
        seen.add(key);

        const preferredSpaceId = row.preferredSpaceName
          ? (activeSpaceByKey.get(comparableText(row.preferredSpaceName)) ??
            null)
          : null;

        const created = await this.writer.createWorkPlanItem(
          scope,
          plan.id,
          {
            title: row.title,
            description: row.description,
            category: row.category,
            scope: row.scope,
            proposedStartsOn: row.proposedStartsOn,
            proposedEndsOn: row.proposedEndsOn,
            isAllDay: row.isAllDay,
            startMinute: row.startMinute,
            endMinute: row.endMinute,
            preferredSpaceId,
            estimatedBudget: row.estimatedBudget,
            budgetLineId: null,
            displayOrder: nextOrder,
          },
          tx,
        );
        nextOrder += 10;
        createdItems.push(created);
      }

      await this.audit.record(
        {
          action: 'WORK_PLAN_ITEMS_IMPORTED',
          entity: 'DirectiveWorkPlan',
          entityId: plan.id,
          actor: tenant,
          changes: buildAuditChanges(
            null,
            {
              year: plan.year,
              directiveId: plan.directiveId,
              workPlanId: plan.id,
              createdCount: createdItems.length,
              skippedCount,
              errorCount: rowErrors.length,
            },
            [
              'year',
              'directiveId',
              'workPlanId',
              'createdCount',
              'skippedCount',
              'errorCount',
            ],
          ),
          ipAddress,
        },
        tx,
      );

      return {
        createdCount: createdItems.length,
        skippedCount,
        errorCount: rowErrors.length,
        rowErrors,
        items: createdItems,
      };
    });
  }

  async updateItem(
    tenant: TenantContext,
    workPlanId: number,
    itemId: number,
    command: SaveWorkPlanItemCommand,
    ipAddress: string | null,
  ): Promise<WorkPlanItemData> {
    const scope = requireCongregationScope(
      tenant,
      'editar actividades del plan de trabajo',
    );
    const title = collapseSpaces(command.title);
    if (!title) {
      throw new InvalidInputException('El título de la actividad es obligatorio.');
    }
    const window = normalizeAndAssertTimeWindow({
      startsOn: command.proposedStartsOn,
      endsOn: command.proposedEndsOn,
      isAllDay: command.isAllDay,
      startMinute: command.startMinute ?? null,
      endMinute: command.endMinute ?? null,
    });

    return this.transactions.run(async (tx) => {
      const plan = await this.loadLockedEditablePlan(scope, workPlanId, tx);
      const current = plan.items.find((item) => item.id === itemId);
      if (!current) {
        throw new NotFoundDomainException(
          'La actividad no existe dentro de este plan.',
        );
      }
      assertWorkPlanItemEditable(current.status);
      assertDateWithinScheduleYear(
        window.startsOn,
        plan.year,
        'la actividad del plan',
      );
      await this.validateItemRefs(
        scope,
        command.preferredSpaceId ?? null,
        command.budgetLineId ?? null,
        tx,
      );

      const updated = await this.writer.updateWorkPlanItem(
        scope,
        itemId,
        {
          title,
          description: command.description
            ? collapseSpaces(command.description)
            : null,
          category: command.category ?? current.category,
          scope: command.scope ?? current.scope,
          proposedStartsOn: window.startsOn,
          proposedEndsOn: window.endsOn,
          isAllDay: window.isAllDay,
          startMinute: window.startMinute,
          endMinute: window.endMinute,
          preferredSpaceId: command.preferredSpaceId ?? null,
          estimatedBudget: command.estimatedBudget ?? null,
          budgetLineId: command.budgetLineId ?? null,
          ...(command.displayOrder !== undefined
            ? { displayOrder: command.displayOrder }
            : {}),
        },
        tx,
      );
      if (!updated) {
        throw new NotFoundDomainException('No se pudo actualizar la actividad.');
      }

      await this.audit.record(
        {
          action: 'WORK_PLAN_LOADED',
          entity: 'WorkPlanItem',
          entityId: updated.id,
          actor: tenant,
          changes: buildAuditChanges(
            {
              startsOn: current.proposedStartsOn,
              endsOn: current.proposedEndsOn,
              spaceId: current.preferredSpaceId,
            },
            {
              startsOn: updated.proposedStartsOn,
              endsOn: updated.proposedEndsOn,
              spaceId: updated.preferredSpaceId,
            },
            ['startsOn', 'endsOn', 'spaceId'],
          ),
          ipAddress,
        },
        tx,
      );
      return updated;
    });
  }

  async deleteItem(
    tenant: TenantContext,
    workPlanId: number,
    itemId: number,
    ipAddress: string | null,
  ): Promise<void> {
    const scope = requireCongregationScope(
      tenant,
      'eliminar actividades del plan de trabajo',
    );
    await this.transactions.run(async (tx) => {
      const plan = await this.loadLockedEditablePlan(scope, workPlanId, tx);
      const current = plan.items.find((item) => item.id === itemId);
      if (!current) {
        throw new NotFoundDomainException(
          'La actividad no existe dentro de este plan.',
        );
      }
      assertWorkPlanItemEditable(current.status);
      await this.writer.deleteWorkPlanItem(scope, itemId, tx);
      await this.audit.record(
        {
          action: 'WORK_PLAN_ITEM_DELETED',
          entity: 'WorkPlanItem',
          entityId: itemId,
          actor: tenant,
          changes: buildAuditChanges(
            {
              year: plan.year,
              directiveId: plan.directiveId,
              workPlanId: plan.id,
              workPlanItemId: itemId,
            },
            {
              year: plan.year,
              directiveId: plan.directiveId,
              workPlanId: plan.id,
              workPlanItemId: null,
            },
            ['workPlanItemId'],
          ),
          ipAddress,
        },
        tx,
      );
    });
  }

  async submitForReview(
    tenant: TenantContext,
    workPlanId: number,
    ipAddress: string | null,
  ): Promise<DirectiveWorkPlanDetail> {
    const scope = requireCongregationScope(
      tenant,
      'radicar planes de trabajo para revisión de Junta Local',
    );

    return this.transactions.run(async (tx) => {
      const plan = await this.reader.findWorkPlanById(scope, workPlanId, tx);
      if (!plan) {
        throw new NotFoundDomainException(
          'El plan de trabajo no existe en esta sede.',
        );
      }
      const locked = await this.writer.lockScheduleForUpdate(
        scope,
        plan.annualScheduleId,
        tx,
      );
      if (!locked) {
        throw new NotFoundDomainException('El cronograma anual no existe.');
      }
      assertScheduleNotClosed(locked.status);
      assertWorkPlanTransition(plan.status, 'PENDING_REVIEW');

      if (plan.items.length === 0) {
        throw new BusinessRuleException(
          'Carga al menos una actividad en el plan de trabajo antes de radicarlo ante la Junta Local.',
          'WORK_PLAN_EMPTY',
        );
      }

      // If any items remained ADJUSTMENT_REQUESTED after edits, normalize them back to PROPOSED on resubmission.
      for (const item of plan.items) {
        if (item.status === 'ADJUSTMENT_REQUESTED') {
          await this.writer.updateWorkPlanItemDecision(
            scope,
            item.id,
            {
              status: 'PROPOSED',
              decisionComment: item.decisionComment,
              decidedById: tenant.userId,
              decidedAt: this.clock.now(),
            },
            tx,
          );
        }
      }

      const now = this.clock.now();
      await this.writer.updateWorkPlanStatus(
        scope,
        plan.id,
        {
          status: 'PENDING_REVIEW',
          submittedForReviewAt: now,
        },
        tx,
      );
      if (locked.status === 'DRAFT') {
        await this.writer.updateScheduleStatus(
          scope,
          locked.id!,
          { status: 'IN_REVIEW' },
          tx,
        );
      }
      await this.writer.createDecisionLog(
        scope,
        {
          workPlanId: plan.id,
          workPlanItemId: null,
          decision: 'SUBMITTED_FOR_REVIEW',
          actaReference: null,
          comment: `Plan radicado por Secretaría con ${plan.items.length} actividad(es).`,
          decidedById: tenant.userId,
        },
        tx,
      );

      await this.audit.record(
        {
          action: 'WORK_PLAN_SUBMITTED_FOR_REVIEW',
          entity: 'DirectiveWorkPlan',
          entityId: plan.id,
          actor: tenant,
          changes: buildAuditChanges(
            { year: plan.year, directiveId: plan.directiveId, status: plan.status },
            {
              year: plan.year,
              directiveId: plan.directiveId,
              status: 'PENDING_REVIEW',
            },
            ['year', 'directiveId', 'status'],
          ),
          ipAddress,
        },
        tx,
      );

      const updated = await this.reader.findWorkPlanById(scope, plan.id, tx);
      if (!updated) {
        throw new NotFoundDomainException('No se pudo leer el plan radicado.');
      }
      return updated;
    });
  }

  private async loadLockedEditablePlan(
    scope: ReturnType<typeof requireCongregationScope>,
    workPlanId: number,
    tx: import('../../../../common/persistence/transaction.js').Transaction,
  ): Promise<DirectiveWorkPlanDetail> {
    const plan = await this.reader.findWorkPlanById(scope, workPlanId, tx);
    if (!plan) {
      throw new NotFoundDomainException(
        'El plan de trabajo no existe en esta sede.',
      );
    }
    const locked = await this.writer.lockScheduleForUpdate(
      scope,
      plan.annualScheduleId,
      tx,
    );
    if (!locked) {
      throw new NotFoundDomainException('El cronograma anual no existe.');
    }
    assertScheduleNotClosed(locked.status);
    assertWorkPlanEditable(plan.status);
    return plan;
  }

  private async validateItemRefs(
    scope: ReturnType<typeof requireCongregationScope>,
    preferredSpaceId: number | null,
    budgetLineId: number | null,
    tx: import('../../../../common/persistence/transaction.js').Transaction,
  ): Promise<void> {
    if (preferredSpaceId !== null) {
      const space = await this.reader.findSpaceById(scope, preferredSpaceId, tx);
      if (!space) {
        throw new NotFoundDomainException(
          'El espacio sugerido no existe en esta sede.',
        );
      }
      if (!space.isActive) {
        throw new BusinessRuleException(
          `El espacio «${space.name}» está inactivo.`,
          'SPACE_INACTIVE',
        );
      }
    }
    if (budgetLineId !== null) {
      const line = await this.budgets.findCommitteeLine(scope, budgetLineId);
      if (!line) {
        throw new NotFoundDomainException(
          'La línea presupuestal sugerida no existe en esta sede.',
        );
      }
    }
  }
}
