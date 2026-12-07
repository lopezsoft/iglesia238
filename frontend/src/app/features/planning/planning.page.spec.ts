import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { Permission } from '../../core/auth/permission';
import { DomainError } from '../../core/errors/domain-error';
import { bogotaTodayIso } from '../../core/time/bogota-date';
import {
  AnnualSchedule,
  BatchItemsResult,
  CheckConflictsResult,
  CongregationSpace,
  CopyScheduleResult,
  DirectiveWorkPlanDetail,
  DirectiveWorkPlanSummary,
  ImportItemsResult,
  PlanningOverview,
  RecordDecisionsResult,
  ReviewQueuePlan,
  ScheduleEvent,
  ScheduleEventDetail,
  WorkPlanItem,
} from './data/planning.models';
import { PlanningRepository } from './data/planning.repository';
import { PlanningPage } from './planning.page';

const CURRENT_YEAR = Number(bogotaTodayIso().slice(0, 4));
const BUSY_DATE = `${CURRENT_YEAR}-03-14`;

function makeEvents(): ScheduleEvent[] {
  const titles = [
    'Ayuno congregacional de Damas',
    'Ensayo de alabanza Jóvenes',
    'Escuela Dominical infantil',
    'Reunión comité de Evangelismo',
    'Taller de Obra Social',
    'Culto unido de adoración',
  ];
  return titles.map((title, idx) => ({
    id: idx + 1,
    annualScheduleId: 100,
    year: CURRENT_YEAR,
    directiveId: idx % 2 === 0 ? 1 : 2,
    directiveName: idx % 2 === 0 ? 'Comité de Damas Dorcas' : 'Sociedad de Jóvenes',
    directiveKind: 'COMMITTEE',
    workPlanItemId: null,
    seriesGroupId: null,
    title,
    normalizedTitle: title.toLowerCase(),
    description: null,
    category: 'SPECIAL_SERVICE',
    scope: 'CONGREGATION_WIDE',
    startsOn: BUSY_DATE,
    endsOn: BUSY_DATE,
    isAllDay: false,
    startMinute: 8 * 60 + idx * 90,
    endMinute: 9 * 60 + idx * 90,
    spaceId: 1,
    spaceName: 'Templo Principal',
    spaceColorToken: 'blue',
    spaceIsExclusive: true,
    externalLocation: null,
    responsibleMemberId: null,
    responsibleMemberName: null,
    budgetLineId: null,
    attendanceSessionId: null,
    status: 'CONFIRMED',
    hasWarnings: idx === 5,
    warningsAcknowledged: idx === 5,
    conflictNote: null,
    revisionCount: 0,
  }));
}

function makeOverview(): PlanningOverview {
  const events = makeEvents();
  return {
    year: CURRENT_YEAR,
    availableYears: [CURRENT_YEAR],
    congregationName: 'Sede Central',
    schedule: {
      id: 100,
      year: CURRENT_YEAR,
      status: 'IN_REVIEW',
      approvalActaRef: null,
      approvedAt: null,
      approvedByName: null,
      publishedAt: null,
      closedAt: null,
      notes: null,
    },
    spaces: [
      { id: 1, name: 'Templo Principal', capacity: 250, colorToken: 'blue', isExclusive: true, isActive: true },
      { id: 2, name: 'Salón de Jóvenes', capacity: 60, colorToken: 'indigo', isExclusive: false, isActive: true },
    ],
    directives: [
      { id: 1, name: 'Comité de Damas Dorcas', kind: 'COMMITTEE', fundId: 11, isActive: true, activeTermId: 1, activeTermLabel: `Vigencia ${CURRENT_YEAR}` },
      { id: 2, name: 'Sociedad de Jóvenes', kind: 'COMMITTEE', fundId: 12, isActive: true, activeTermId: 2, activeTermLabel: `Vigencia ${CURRENT_YEAR}` },
    ],
    members: [{ id: 10, fullName: 'María Pérez' }],
    budgetLines: [],
    workPlans: [
      {
        id: 201,
        annualScheduleId: 100,
        year: CURRENT_YEAR,
        directiveId: 2,
        directiveName: 'Sociedad de Jóvenes',
        directiveKind: 'COMMITTEE',
        directiveTermId: 2,
        objective: 'Consolidación juvenil',
        status: 'PENDING_REVIEW',
        receivedOn: `${CURRENT_YEAR}-01-10`,
        receivedChannel: 'WHATSAPP',
        presenterLabel: 'Líder de Jóvenes',
        loadedByName: 'Secretaría',
        submittedForReviewAt: `${CURRENT_YEAR}-01-11T10:00:00Z`,
        reviewActaRef: null,
        reviewSummary: null,
        reviewedAt: null,
        counts: { total: 1, proposed: 1, adjustmentRequested: 0, approved: 0, rejected: 0, scheduled: 0, cancelled: 0 },
      },
    ],
    proposedItems: [],
    events,
    kpis: {
      totalEvents: events.length,
      activeEvents: events.length,
      confirmedEvents: events.length,
      simultaneousWarningEvents: 1,
      workPlansTotal: 1,
      workPlansPendingReview: 1,
      approvedUnscheduledItems: 0,
    },
  };
}

class FakePlanningRepository extends PlanningRepository {
  overviewData = makeOverview();
  requireWarningAckOnDecisions = true;
  recordedDecisionAck: boolean | undefined;

  getOverview(): Observable<PlanningOverview> {
    return of(this.overviewData);
  }
  checkConflicts(): Observable<CheckConflictsResult> {
    return of({
      severity: 'NONE',
      hasBlocking: false,
      hasWarnings: false,
      findings: [],
      blocking: [],
      warnings: [],
      suggestedDates: [],
      occurrenceCount: 1,
    });
  }
  getEventDetail(eventId: number): Observable<ScheduleEventDetail> {
    const ev = this.overviewData.events.find((e) => e.id === eventId) ?? this.overviewData.events[0];
    return of({ ...ev, revisions: [], currentWarnings: [] });
  }
  createEvent(): Observable<readonly ScheduleEvent[]> {
    return of([]);
  }
  updateEvent(): Observable<ScheduleEvent> {
    throw new Error('not used');
  }
  moveEvent(): Observable<ScheduleEvent> {
    throw new Error('not used');
  }
  cancelEvent(): Observable<ScheduleEvent> {
    throw new Error('not used');
  }
  copySchedule(): Observable<CopyScheduleResult> {
    throw new Error('not used');
  }
  changeScheduleStatus(year: number, input: { readonly status: AnnualSchedule['status'] }): Observable<AnnualSchedule> {
    return of({ ...this.overviewData.schedule, year, status: input.status });
  }
  listWorkPlans(): Observable<readonly DirectiveWorkPlanSummary[]> {
    return of(this.overviewData.workPlans);
  }
  getWorkPlanDetail(workPlanId: number): Observable<DirectiveWorkPlanDetail> {
    const plan = this.overviewData.workPlans.find((p) => p.id === workPlanId) ?? this.overviewData.workPlans[0];
    return of({
      ...plan,
      items: [
        {
          id: 901,
          workPlanId: plan.id,
          title: 'Vigilia Distrital de Jóvenes',
          description: null,
          category: 'RETREAT',
          scope: 'CONGREGATION_WIDE',
          proposedStartsOn: BUSY_DATE,
          proposedEndsOn: BUSY_DATE,
          isAllDay: false,
          startMinute: 19 * 60,
          endMinute: 22 * 60,
          preferredSpaceId: 1,
          preferredSpaceName: 'Templo Principal',
          estimatedBudget: null,
          budgetLineId: null,
          status: 'PROPOSED',
          decisionComment: null,
          decidedAt: null,
          displayOrder: 1,
          scheduledEventIds: [],
        },
      ],
      decisions: [],
    });
  }
  getReviewQueue(): Observable<readonly ReviewQueuePlan[]> {
    const plan = this.overviewData.workPlans[0];
    return of([
      {
        plan,
        warningItemsCount: 1,
        items: [
          {
            item: {
              id: 901,
              workPlanId: plan.id,
              title: 'Vigilia Distrital de Jóvenes',
              description: null,
              category: 'RETREAT',
              scope: 'CONGREGATION_WIDE',
              proposedStartsOn: BUSY_DATE,
              proposedEndsOn: BUSY_DATE,
              isAllDay: false,
              startMinute: 19 * 60,
              endMinute: 22 * 60,
              preferredSpaceId: 1,
              preferredSpaceName: 'Templo Principal',
              estimatedBudget: null,
              budgetLineId: null,
              status: 'PROPOSED',
              decisionComment: null,
              decidedAt: null,
              displayOrder: 1,
              scheduledEventIds: [],
            },
            findings: [
              {
                code: 'CROSS_DIRECTIVE_CONCURRENCY',
                severity: 'WARNING',
                message: 'Coincide en horario con otro evento.',
                conflictingEventId: 1,
                conflictingEventTitle: 'Ayuno congregacional de Damas',
                conflictingDirectiveId: 1,
                conflictingDirectiveName: 'Comité de Damas Dorcas',
                conflictingStartsOn: BUSY_DATE,
                conflictingEndsOn: BUSY_DATE,
                conflictingTimeRange: '19:00 - 21:00',
                conflictingSpaceName: 'Templo Principal',
              },
            ],
          },
        ],
      },
    ]);
  }
  upsertWorkPlan(): Observable<DirectiveWorkPlanDetail> {
    throw new Error('not used');
  }
  addWorkPlanItem(): Observable<WorkPlanItem> {
    throw new Error('not used');
  }
  addWorkPlanItemsBatch(): Observable<BatchItemsResult> {
    throw new Error('not used');
  }
  importWorkPlanCsv(): Observable<ImportItemsResult> {
    throw new Error('not used');
  }
  updateWorkPlanItem(): Observable<WorkPlanItem> {
    throw new Error('not used');
  }
  deleteWorkPlanItem(): Observable<void> {
    throw new Error('not used');
  }
  submitWorkPlan(): Observable<DirectiveWorkPlanDetail> {
    throw new Error('not used');
  }
  recordDecisions(
    workPlanId: number,
    input: { readonly acknowledgeWarnings?: boolean },
  ): Observable<RecordDecisionsResult> {
    this.recordedDecisionAck = input.acknowledgeWarnings;
    if (this.requireWarningAckOnDecisions && !input.acknowledgeWarnings) {
      return throwError(
        () =>
          new DomainError(
            'WARNING_CONFIRMATION_REQUIRED',
            'Se detectaron eventos simultáneos. Confirma explícitamente para programar.',
            409,
            null,
            {
              warnings: [
                {
                  code: 'CROSS_DIRECTIVE_CONCURRENCY',
                  severity: 'WARNING',
                  message: 'Coincide en horario con Comité de Damas Dorcas',
                  conflictingEventId: 1,
                  conflictingEventTitle: 'Ayuno congregacional de Damas',
                  conflictingDirectiveId: 1,
                  conflictingDirectiveName: 'Comité de Damas Dorcas',
                  conflictingStartsOn: BUSY_DATE,
                  conflictingEndsOn: BUSY_DATE,
                  conflictingTimeRange: '19:00 - 21:00',
                  conflictingSpaceName: 'Templo Principal',
                },
              ],
            },
          ),
      );
    }
    const plan = this.overviewData.workPlans[0];
    return of({
      plan: { ...plan, id: workPlanId, status: 'REVIEWED', items: [], decisions: [] },
      decidedCount: 1,
      scheduledCount: 1,
      skippedDuplicates: 0,
      createdEvents: [],
    });
  }
  scheduleApprovedItem(): Observable<ScheduleEvent> {
    throw new Error('not used');
  }
  createSpace(): Observable<CongregationSpace> {
    throw new Error('not used');
  }
  updateSpace(): Observable<CongregationSpace> {
    throw new Error('not used');
  }
  downloadAnnualPdf(): Observable<Blob> {
    return of(new Blob(['pdf']));
  }
  downloadMonthlyPdf(): Observable<Blob> {
    return of(new Blob(['pdf']));
  }
  downloadCsv(): Observable<Blob> {
    return of(new Blob(['csv']));
  }
  downloadIcs(): Observable<Blob> {
    return of(new Blob(['ics']));
  }
  downloadImportTemplateCsv(): Observable<Blob> {
    return of(new Blob(['csv']));
  }
}

async function renderPage(
  repository = new FakePlanningRepository(),
  permissions: readonly Permission[] = ['planning.read', 'planning.manage', 'planning.approve'],
  congregationId: number | null = 10,
) {
  const auth = {
    can: (permission: Permission) => permissions.includes(permission),
    tenant: signal({ denominationId: 1, congregationId }),
  };

  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: PlanningRepository, useValue: repository },
      { provide: AuthService, useValue: auth },
    ],
  });

  const fixture = TestBed.createComponent(PlanningPage);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, element: fixture.nativeElement as HTMLElement, repository };
}

function findButton(element: HTMLElement, text: string): HTMLButtonElement {
  const btn = [...element.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
    b.textContent?.includes(text),
  );
  if (!btn) {
    throw new Error(`Button with text "${text}" not found`);
  }
  return btn;
}

describe('PlanningPage', () => {
  beforeAll(() => {
    HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
      this.removeAttribute('open');
      this.dispatchEvent(new Event('close'));
    };
  });

  it('asks to choose a congregation when scoped to denomination level', async () => {
    const { element } = await renderPage(new FakePlanningRepository(), ['planning.read'], null);
    expect(element.textContent).toContain('Selecciona una iglesia local');
  });

  it('renders 12 months in Year view and switches across Mes, Semana, Día, and Agenda', async () => {
    const { fixture, element } = await renderPage();

    expect(element.querySelectorAll('.mini-month').length).toBe(12);
    expect(element.textContent).toContain('Enero');
    expect(element.textContent).toContain('Diciembre');

    findButton(element, 'Mes').click();
    fixture.detectChanges();
    expect(element.querySelector('.month-board')).not.toBeNull();

    findButton(element, 'Semana').click();
    fixture.detectChanges();
    expect(element.querySelector('.time-grid')).not.toBeNull();

    findButton(element, 'Día').click();
    fixture.detectChanges();
    expect(element.querySelector('.time-grid')).not.toBeNull();

    findButton(element, 'Agenda').click();
    fixture.detectChanges();
    expect(element.textContent).toContain('Ayuno congregacional de Damas');
    expect(element.textContent).toContain('Ensayo de alabanza Jóvenes');
  });

  it('filters calendar entries by directive layer toggles in sidebar', async () => {
    const { fixture, element } = await renderPage();
    findButton(element, 'Agenda').click();
    fixture.detectChanges();
    expect(element.textContent).toContain('Ayuno congregacional de Damas');
    expect(element.textContent).toContain('Ensayo de alabanza Jóvenes');

    findButton(element, 'Ninguna').click();
    fixture.detectChanges();
    expect(element.textContent).toContain('Sin actividades en el filtro actual');

    const checkboxes = element.querySelectorAll<HTMLInputElement>('.cal-layer input[type="checkbox"]');
    checkboxes[0].click();
    fixture.detectChanges();
    expect(element.textContent).toContain('Ayuno congregacional de Damas');
    expect(element.textContent).not.toContain('Ensayo de alabanza Jóvenes');
  });

  it('opens the day drawer showing all 6 simultaneous-day activities without truncation', async () => {
    const { fixture, element } = await renderPage();
    const cards = element.querySelectorAll('.mini-month');
    const marchCard = cards[2];
    const day14 = [...marchCard.querySelectorAll<HTMLButtonElement>('.mini-day')].find(
      (b) => b.querySelector('.mini-day__num')?.textContent?.trim() === '14',
    );
    expect(day14).toBeDefined();
    day14!.click();
    fixture.detectChanges();

    const drawer = element.querySelector('app-day-events-drawer');
    expect(drawer?.querySelectorAll('.day-drawer__item').length).toBe(6);
    const drawerText = drawer?.textContent ?? '';
    expect(drawerText).toContain('Ayuno congregacional de Damas');
    expect(drawerText).toContain('Culto unido de adoración');
  });

  it('handles Junta Local approval with simultaneous-event confirmation flow', async () => {
    const repo = new FakePlanningRepository();
    const { fixture, element } = await renderPage(repo);

    const reviewTab = [...element.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((t) =>
      t.textContent?.includes('Aprobación Junta Local'),
    );
    reviewTab?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(element.textContent).toContain('Vigilia Distrital de Jóvenes');
    expect(element.textContent).toContain('1 advertencia(s)');

    // First submit without acknowledgment triggers 409 WARNING_CONFIRMATION_REQUIRED
    findButton(element, 'Registrar decisiones de Junta').click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(repo.recordedDecisionAck).toBe(false);
    expect(element.textContent).toContain('Confirma explícitamente');

    // Now acknowledge simultaneous warning and re-submit
    const ackCheckbox = element.querySelector<HTMLInputElement>('#ack-plan-201');
    expect(ackCheckbox).not.toBeNull();
    ackCheckbox!.click();
    fixture.detectChanges();

    findButton(element, 'Registrar decisiones de Junta').click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(repo.recordedDecisionAck).toBe(true);
    expect(element.textContent).toContain('Decisiones registradas');
  });
});
