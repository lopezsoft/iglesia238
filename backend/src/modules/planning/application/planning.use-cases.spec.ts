import {
  describeCrossTenantIsolation,
  expectNotFound,
} from '../../../../test/support/cross-tenant.js';
import {
  TENANT_A,
  TENANT_B,
  buildTenantContext,
} from '../../../../test/support/tenants.js';
import type { TenantContext } from '../../../common/tenancy/tenant-context.js';
import type { ReportIssuer } from '../../../common/reports/report-issuer.js';
import {
  ConflictDomainException,
  ForbiddenDomainException,
} from '../../../common/errors/domain.exception.js';
import { ConflictEvaluator } from '../domain/conflict-rules/conflict-evaluator.js';
import { PlanningCsvExporter } from './export/planning-csv.exporter.js';
import { PlanningIcsExporter } from './export/planning-ics.exporter.js';
import { PlanningPdfExporter } from './export/planning-pdf.exporter.js';
import { CheckEventConflictsUseCase } from './use-cases/check-event-conflicts.use-case.js';
import { GetAnnualCalendarUseCase } from './use-cases/get-annual-calendar.use-case.js';
import { ManageAnnualScheduleStatusUseCase } from './use-cases/manage-annual-schedule-status.use-case.js';
import { ManageScheduleEventsUseCases } from './use-cases/manage-schedule-events.use-cases.js';
import { ManageSpacesUseCases } from './use-cases/manage-spaces.use-cases.js';
import { ManageWorkPlansUseCases } from './use-cases/manage-work-plans.use-cases.js';
import { ReviewWorkPlanUseCases } from './use-cases/review-work-plan.use-cases.js';
import {
  FakePlanningAudit,
  FakePlanningClock,
  FakePlanningTransactions,
  InMemoryPlanningStore,
} from '../testing/in-memory-planning.doubles.js';

function createWorld() {
  const clock = new FakePlanningClock();
  const transactions = new FakePlanningTransactions();
  const audit = new FakePlanningAudit();
  const store = new InMemoryPlanningStore(clock);
  const evaluator = new ConflictEvaluator();

  store.congregations.set(10, { denominationId: 1, name: 'Se la Capilla' });
  store.congregations.set(11, { denominationId: 1, name: 'La Primavera' });
  store.congregations.set(20, { denominationId: 2, name: 'Iglesia Norte' });

  store.directives.set(101, {
    id: 101,
    denominationId: 1,
    congregationId: 10,
    name: 'Jóvenes',
    kind: 'COMMITTEE',
    fundId: 1,
    isActive: true,
    activeTermId: 1,
    activeTermLabel: 'Vigencia 2026',
  });
  store.directives.set(102, {
    id: 102,
    denominationId: 1,
    congregationId: 10,
    name: 'Damas Dorcas',
    kind: 'COMMITTEE',
    fundId: 2,
    isActive: true,
    activeTermId: 2,
    activeTermLabel: 'Vigencia 2026',
  });

  store.members.set(501, {
    id: 501,
    denominationId: 1,
    congregationId: 10,
    fullName: 'Ana Martínez',
  });

  store.budgetLines.set(801, {
    id: 801,
    denominationId: 1,
    congregationId: 10,
    year: 2026,
    fundId: 1,
    fundName: 'Jóvenes',
    accountCode: '5195',
    accountName: 'Eventos Juveniles',
    annualAmount: 2_000_000,
  });

  const spaces = new ManageSpacesUseCases(store, store, transactions, audit);
  const calendar = new GetAnnualCalendarUseCase(
    store,
    store,
    store,
    store,
    evaluator,
    clock,
  );
  const conflicts = new CheckEventConflictsUseCase(store, evaluator);
  const scheduleStatus = new ManageAnnualScheduleStatusUseCase(
    store,
    store,
    transactions,
    audit,
    evaluator,
    clock,
  );
  const workPlans = new ManageWorkPlansUseCases(
    store,
    store,
    store,
    store,
    transactions,
    audit,
    spaces,
    clock,
  );
  const reviews = new ReviewWorkPlanUseCases(
    store,
    store,
    transactions,
    audit,
    evaluator,
    clock,
  );
  const events = new ManageScheduleEventsUseCases(
    store,
    store,
    store,
    store,
    transactions,
    audit,
    evaluator,
    spaces,
  );

  const mockReportIssuer = {
    signatories: vi.fn().mockResolvedValue({
      pastorName: 'Pastor Ejemplo',
      pastorDocument: '123456',
      pastorDocumentPlace: 'Cartagena',
      treasurerName: 'Tesorera Ejemplo',
      fiscalName: 'Fiscal Ejemplo',
      motto: 'Todo decente y en orden',
    }),
    pdf: vi.fn().mockResolvedValue(Buffer.from('%PDF-1.4\n%mock')),
  } as unknown as ReportIssuer;

  const pdfExporter = new PlanningPdfExporter(store, store, mockReportIssuer);
  const csvExporter = new PlanningCsvExporter(store, store);
  const icsExporter = new PlanningIcsExporter(store, store, clock);

  const secretary = buildTenantContext({
    permissions: ['planning.read', 'planning.manage'],
    roleCodes: ['SECRETARY'],
    userId: 10,
  });
  const pastor = buildTenantContext({
    permissions: ['planning.read', 'planning.manage', 'planning.approve'],
    roleCodes: ['PASTOR'],
    userId: 11,
  });

  return {
    store,
    audit,
    clock,
    spaces,
    calendar,
    conflicts,
    scheduleStatus,
    workPlans,
    reviews,
    events,
    pdfExporter,
    csvExporter,
    icsExporter,
    mockReportIssuer,
    secretary,
    pastor,
  };
}

function contextFor(scope: { denominationId: number; congregationId: number | null }, perms: readonly string[]): TenantContext {
  return buildTenantContext({
    denominationId: scope.denominationId,
    congregationId: scope.congregationId,
    permissions: perms,
  });
}

async function expectConflictCode(
  promise: Promise<unknown>,
  code: string,
): Promise<ConflictDomainException> {
  try {
    await promise;
    throw new Error(`Expected ConflictDomainException(${code}) but resolved`);
  } catch (err) {
    expect(err).toBeInstanceOf(ConflictDomainException);
    const conflict = err as ConflictDomainException;
    expect(conflict.code).toBe(code);
    return conflict;
  }
}

describe('Planning Use Cases (End-to-End Domain & Application)', () => {
  it('completes Secretaría loading (CSV/batch) -> Junta review -> simultaneous calendar warnings -> move -> cancel -> export', async () => {
    const w = createWorld();

    // 1. Secretaría loads Dorcas work plan received via WhatsApp (no directive login needed)
    const dorcasPlan = await w.workPlans.upsertWorkPlan(
      w.secretary,
      {
        year: 2026,
        directiveId: 102,
        receivedOn: '2026-01-10',
        receivedChannel: 'WHATSAPP',
        presenterLabel: 'Hermana Marta (Presidenta Dorcas)',
        objective: 'Actividades misioneras y de servicio',
      },
      '127.0.0.1',
    );
    expect(dorcasPlan.receivedChannel).toBe('WHATSAPP');
    expect(dorcasPlan.presenterLabel).toBe('Hermana Marta (Presidenta Dorcas)');

    // Verify no PII keys leaked into audit logs
    expect(JSON.stringify(w.audit.entries)).not.toContain('Hermana Marta');

    // Empty plan cannot be submitted
    await expect(
      w.workPlans.submitForReview(w.secretary, dorcasPlan.id, null),
    ).rejects.toThrow(/al menos una actividad/i);

    // Import template & CSV rows
    const template = w.workPlans.buildImportTemplateCsv();
    expect(template.filename).toBe('plantilla-plan-trabajo-directiva.csv');

    const importResult = await w.workPlans.importItemsCsv(
      w.secretary,
      dorcasPlan.id,
      [
        'titulo;fecha_inicio;fecha_fin;hora_inicio;hora_fin;todo_el_dia;categoria;alcance;espacio;presupuesto_estimado;descripcion',
        'Culto Misionero Dorcas;2026-06-20;;19:00;21:00;NO;Culto especial;Toda la iglesia;Templo Principal;350000;Con ofrenda misionera',
        'Culto Misionero Dorcas;2026-06-20;;19:00;21:00;NO;Culto especial;Toda la iglesia;Templo Principal;350000;Fila repetida',
        'Taller Dorcas;2027-01-10;;09:00;11:00;NO;Taller;Interno;;0;Año equivocado',
      ].join('\n'),
      null,
    );
    expect(importResult.createdCount).toBe(1);
    expect(importResult.skippedCount).toBe(1);
    expect(importResult.errorCount).toBe(1);

    // Batch load
    const batch = await w.workPlans.addItemsBatch(
      w.secretary,
      dorcasPlan.id,
      [
        {
          title: 'Visita Social',
          category: 'SOCIAL_WORK',
          scope: 'EXTERNAL',
          proposedStartsOn: '2026-07-04',
          proposedEndsOn: '2026-07-04',
          isAllDay: false,
          startMinute: 9 * 60,
          endMinute: 12 * 60,
        },
      ],
      null,
    );
    expect(batch.createdCount).toBe(1);

    // Submit for review -> PENDING_REVIEW and advances AnnualSchedule from DRAFT -> IN_REVIEW
    const submitted = await w.workPlans.submitForReview(
      w.secretary,
      dorcasPlan.id,
      null,
    );
    expect(submitted.status).toBe('PENDING_REVIEW');

    // Junta Local reviews queue and approves + schedules immediately
    const queue = await w.reviews.getReviewQueue(w.pastor, 2026);
    expect(queue).toHaveLength(1);
    expect(queue[0].items).toHaveLength(2);

    const decisionRes = await w.reviews.recordDecisions(
      w.pastor,
      dorcasPlan.id,
      {
        actaReference: 'Acta JL-002-2026',
        scheduleImmediately: true,
        decisions: [
          { workPlanItemId: submitted.items[0].id, decision: 'APPROVED' },
          { workPlanItemId: submitted.items[1].id, decision: 'REJECTED', comment: 'Reprogramar en agosto' },
        ],
      },
      null,
    );
    expect(decisionRes.plan.status).toBe('REVIEWED');
    expect(decisionRes.scheduledCount).toBe(1);
    expect(decisionRes.createdEvents[0].title).toBe('Culto Misionero Dorcas');

    // 2. Now Jóvenes schedules a DIFFERENT event at the EXACT SAME date & time -> WARNING_CONFIRMATION_REQUIRED (non-blocking once confirmed!)
    const allSpaces = await w.spaces.list(w.secretary);
    const templo = allSpaces.find((s) => s.name === 'Templo Principal')!;

    const warnErr = await expectConflictCode(
      w.events.create(
        w.secretary,
        {
          year: 2026,
          directiveId: 101,
          title: 'Vigilia Juvenil',
          category: 'RETREAT',
          scope: 'CONGREGATION_WIDE',
          startsOn: '2026-06-20',
          endsOn: '2026-06-20',
          isAllDay: false,
          startMinute: 19 * 60,
          endMinute: 21 * 60,
          spaceId: templo.id,
          responsibleMemberId: 501,
          budgetLineId: 801,
        },
        null,
      ),
      'WARNING_CONFIRMATION_REQUIRED',
    );
    expect(
      (warnErr.details?.['warnings'] as unknown[] | undefined)?.length,
    ).toBeGreaterThan(0);

    // Confirming warnings lets simultaneous events coexist cleanly!
    const [youthEvent] = await w.events.create(
      w.secretary,
      {
        year: 2026,
        directiveId: 101,
        title: 'Vigilia Juvenil',
        category: 'RETREAT',
        scope: 'CONGREGATION_WIDE',
        startsOn: '2026-06-20',
        endsOn: '2026-06-20',
        isAllDay: false,
        startMinute: 19 * 60,
        endMinute: 21 * 60,
        spaceId: templo.id,
        responsibleMemberId: 501,
        acknowledgeWarnings: true,
        conflictNote: 'Se comparte auditorio con coordinación previa',
      },
      null,
    );
    expect(youthEvent.hasWarnings).toBe(true);
    expect(youthEvent.warningsAcknowledged).toBe(true);

    // Exact duplicate for Jóvenes on the same date/time is strictly BLOCKING even with acknowledgeWarnings: true
    await expectConflictCode(
      w.events.create(
        w.secretary,
        {
          year: 2026,
          directiveId: 101,
          title: '  vigilia   JUVENIL ',
          startsOn: '2026-06-20',
          endsOn: '2026-06-20',
          isAllDay: false,
          startMinute: 19 * 60,
          endMinute: 21 * 60,
          acknowledgeWarnings: true,
        },
        null,
      ),
      'DUPLICATE_EVENT',
    );

    // Reschedule youth event -> logs revision & updates status to RESCHEDULED
    const moved = await w.events.move(
      w.secretary,
      youthEvent.id,
      {
        startsOn: '2026-06-27',
        endsOn: '2026-06-27',
        isAllDay: false,
        startMinute: 19 * 60,
        endMinute: 22 * 60,
        reason: 'Acuerdo en junta de líderes',
      },
      null,
    );
    expect(moved.status).toBe('RESCHEDULED');
    const detail = await w.calendar.getEventDetail(w.secretary, moved.id);
    expect(detail.revisions).toHaveLength(1);
    expect(detail.revisions[0].previousStartsOn).toBe('2026-06-20');

    // Exports work cleanly
    const pdf = await w.pdfExporter.annualPdf(w.secretary, 2026, null);
    expect(pdf.filename).toContain('cronograma-anual-se-la-capilla-2026.pdf');
    const csv = await w.csvExporter.annualCsv(w.secretary, 2026, null);
    expect(csv.content).toContain('Culto Misionero Dorcas');
    const ics = await w.icsExporter.annualIcs(w.secretary, 2026, null);
    expect(ics.content).toContain('BEGIN:VCALENDAR');
    expect(ics.content).toContain('TZID:America/Bogota');
    expect(ics.content).toContain('Vigilia Juvenil');

    // Copy to 2027 (creates 2 events, then repeating copy skips both)
    const copied = await w.scheduleStatus.copyFromYear(w.secretary, 2026, 2027, null);
    expect(copied.createdCount).toBe(2);
    expect(copied.skippedCount).toBe(0);
    const copiedAgain = await w.scheduleStatus.copyFromYear(w.secretary, 2026, 2027, null);
    expect(copiedAgain.createdCount).toBe(0);
    expect(copiedAgain.skippedCount).toBe(2);

    // Secretary cannot approve/close schedule (requires planning.approve)
    await expect(
      w.scheduleStatus.changeStatus(w.secretary, 2026, { status: 'APPROVED' }, null),
    ).rejects.toBeInstanceOf(ForbiddenDomainException);

    // Pastor approves, secretary publishes, pastor closes -> CLOSED blocks mutations
    await w.scheduleStatus.changeStatus(
      w.pastor,
      2026,
      { status: 'APPROVED', approvalActaRef: 'Acta JL-010-2026' },
      null,
    );
    await w.scheduleStatus.changeStatus(w.secretary, 2026, { status: 'PUBLISHED' }, null);
    await w.scheduleStatus.changeStatus(w.pastor, 2026, { status: 'CLOSED' }, null);

    await expectConflictCode(
      w.events.cancel(w.secretary, moved.id, 'Prueba de cierre', null),
      'SCHEDULE_CLOSED',
    );
  });

  describeCrossTenantIsolation('Planning work plans and events', {
    arrange: async (owner) => {
      const w = createWorld();
      const ctx = contextFor(owner, ['planning.read', 'planning.manage', 'planning.approve']);
      const [created] = await w.events.create(
        ctx,
        {
          year: 2026,
          directiveId: 101,
          title: 'Culto Especial Aislado',
          startsOn: '2026-09-10',
          endsOn: '2026-09-10',
          isAllDay: true,
        },
        null,
      );
      return { w, eventId: created.id };
    },
    act: async (scope, state) => {
      const actor = contextFor(scope, ['planning.read', 'planning.manage']);
      await state.w.calendar.getEventDetail(actor, state.eventId);
    },
  });

  it('returns 404 when a sibling congregation or another denomination mutates a work plan or space', async () => {
    const w = createWorld();
    const space = await w.spaces.create(w.secretary, { name: 'Salón A' }, null);
    const plan = await w.workPlans.upsertWorkPlan(
      w.secretary,
      { year: 2026, directiveId: 101 },
      null,
    );

    const otherCong = contextFor(TENANT_B, ['planning.read', 'planning.manage', 'planning.approve']);
    const siblingCong = contextFor(
      { denominationId: TENANT_A.denominationId, congregationId: 11 },
      ['planning.read', 'planning.manage', 'planning.approve'],
    );

    await expectNotFound(w.spaces.update(otherCong, space.id, { name: 'X' }, null));
    await expectNotFound(w.spaces.update(siblingCong, space.id, { name: 'X' }, null));
    await expectNotFound(w.workPlans.getDetail(otherCong, plan.id));
    await expectNotFound(w.workPlans.getDetail(siblingCong, plan.id));
  });
});
