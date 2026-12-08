import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { userMessage } from '../../core/errors/domain-error';
import { bogotaTodayIso } from '../../core/time/bogota-date';
import { CustomTooltipDirective } from '../../shared/ui/custom-tooltip.directive';
import { ExportActionsComponent, ExportFormat } from '../../shared/ui/export-actions.component';
import { EmptyStateComponent, LoadingComponent } from '../../shared/ui/feedback.components';
import { IconComponent } from '../../shared/ui/icon.component';
import { PageHeaderComponent } from '../../shared/ui/page-header.component';
import { SearchableSelectComponent, SearchableSelectOption } from '../../shared/ui/searchable-select.component';
import { SegmentedControlComponent, SegmentOption } from '../../shared/ui/segmented-control.component';
import { StatusBadgeComponent } from '../../shared/ui/status-badge.component';
import { TabCardItem, TabCardsComponent } from '../../shared/ui/tab-cards.component';
import { FileDownloadService } from '../../shared/utils/file-download.service';
import { AgendaListViewComponent } from './components/agenda-list-view.component';
import { BoardReviewQueueComponent } from './components/board-review-queue.component';
import { CalendarSidebarComponent } from './components/calendar-sidebar.component';
import { CopyScheduleDialogComponent } from './components/copy-schedule-dialog.component';
import { DayEventsDrawerComponent } from './components/day-events-drawer.component';
import { EventDetailDialogComponent } from './components/event-detail-dialog.component';
import { DragDropMoveRequest, MonthGridViewComponent } from './components/month-grid-view.component';
import { ScheduleEventDialogComponent } from './components/schedule-event-dialog.component';
import { SpacesDialogComponent } from './components/spaces-dialog.component';
import { QuickSlotRequest, WeekDayGridViewComponent } from './components/week-day-grid-view.component';
import { WorkPlansPanelComponent } from './components/work-plans-panel.component';
import { YearGridViewComponent } from './components/year-grid-view.component';
import {
  addDaysIso,
  CalendarEntry,
  formatLongDateEs,
  MONTH_NAMES_ES,
  mondayOfWeekIso,
  normalizeSearch,
  toCalendarEntries,
} from './data/calendar-grid.helper';
import {
  AnnualScheduleStatus,
  CalendarViewMode,
  PlanningOverview,
  SCHEDULE_STATUS_META,
  ScheduleEvent,
} from './data/planning.models';
import { PlanningRepository } from './data/planning.repository';
import { nullableText } from './data/planning-ui.helper';

type PlanningTab = 'calendar' | 'plans' | 'review';

@Component({
  selector: 'app-planning-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AgendaListViewComponent,
    BoardReviewQueueComponent,
    CalendarSidebarComponent,
    CopyScheduleDialogComponent,
    CustomTooltipDirective,
    DayEventsDrawerComponent,
    EmptyStateComponent,
    EventDetailDialogComponent,
    ExportActionsComponent,
    FormsModule,
    IconComponent,
    LoadingComponent,
    MonthGridViewComponent,
    PageHeaderComponent,
    ScheduleEventDialogComponent,
    SearchableSelectComponent,
    SegmentedControlComponent,
    SpacesDialogComponent,
    StatusBadgeComponent,
    TabCardsComponent,
    WeekDayGridViewComponent,
    WorkPlansPanelComponent,
    YearGridViewComponent,
  ],
  templateUrl: './planning.page.html',
  styleUrl: './planning.page.scss',
})
export class PlanningPage {
  private readonly repository = inject(PlanningRepository);
  private readonly auth = inject(AuthService);
  private readonly fileDownload = inject(FileDownloadService);

  protected readonly todayIso = bogotaTodayIso();
  protected readonly year = signal(Number(this.todayIso.slice(0, 4)));
  protected readonly focusedMonth = signal(Number(this.todayIso.slice(5, 7)) - 1);
  protected readonly anchorDate = signal(this.todayIso);
  protected readonly selectedDate = signal<string | null>(this.todayIso);
  protected readonly activeTab = signal<PlanningTab>('calendar');
  protected readonly viewMode = signal<CalendarViewMode>('year');

  protected readonly overview = signal<PlanningOverview | null>(null);
  protected readonly loading = signal(false);
  protected readonly exporting = signal(false);
  protected readonly changingStatus = signal(false);
  protected readonly showApproveBar = signal(false);
  protected approvalActaDraft = '';
  protected readonly error = signal<string | null>(null);
  protected readonly bannerMessage = signal<string | null>(null);

  protected readonly selectedDirectiveIds = signal<readonly number[]>([]);
  protected readonly showProposed = signal(true);
  protected readonly selectedSpaceId = signal<number | null>(null);
  protected readonly searchQuery = signal('');
  private directivesFilterInitialized = false;

  protected readonly drawerOpen = signal(false);
  protected readonly detailModalOpen = signal(false);
  protected readonly detailEventId = signal<number | null>(null);
  protected readonly detailFallbackEvent = signal<ScheduleEvent | null>(null);

  protected readonly eventModalOpen = signal(false);
  protected readonly eventModalMode = signal<'create' | 'edit' | 'move'>('create');
  protected readonly editingEvent = signal<ScheduleEvent | null>(null);
  protected readonly modalDirectiveId = signal<number | null>(null);
  protected readonly modalDateIso = signal<string | null>(null);
  protected readonly modalStartMinute = signal<number | null>(null);
  protected readonly modalEndMinute = signal<number | null>(null);

  protected readonly spacesModalOpen = signal(false);
  protected readonly copyModalOpen = signal(false);
  protected readonly focusedPlanDirectiveId = signal<number | null>(null);
  protected readonly reviewRefreshToken = signal(0);

  protected readonly exportFormats: readonly ExportFormat[] = ['pdf', 'csv', 'ics'];
  protected readonly viewModeOptions: readonly SegmentOption<CalendarViewMode>[] = [
    { value: 'year', label: 'Año' },
    { value: 'month', label: 'Mes' },
    { value: 'week', label: 'Semana' },
    { value: 'day', label: 'Día' },
    { value: 'agenda', label: 'Agenda' },
  ];

  protected readonly congregationScoped = computed(() => this.auth.tenant().congregationId !== null);
  protected readonly canManage = computed(() => this.auth.can('planning.manage'));
  protected readonly canApprove = computed(() => this.auth.can('planning.approve'));
  protected readonly isScheduleClosed = computed(() => this.overview()?.schedule.status === 'CLOSED');

  protected readonly orderedDirectiveIds = computed(() =>
    (this.overview()?.directives ?? []).map((d) => d.id),
  );

  protected readonly approvedUnscheduledItems = computed(() =>
    (this.overview()?.proposedItems ?? []).filter((p) => p.itemStatus === 'APPROVED'),
  );

  protected readonly spaceFilterOptions = computed<SearchableSelectOption<number | null>[]>(() =>
    (this.overview()?.spaces ?? []).map((s) => ({ value: s.id, label: s.name })),
  );

  protected readonly tabItems = computed<readonly TabCardItem[]>(() => {
    const data = this.overview();
    return [
      {
        id: 'calendar',
        title: 'Calendario anual',
        subtitle: data ? `${this.filteredEntries().length} actividades visibles` : 'Vistas Año, Mes, Semana, Día y Agenda',
        icon: 'calendar',
      },
      {
        id: 'plans',
        title: 'Planes de Directivas',
        subtitle: data ? `${data.kpis.workPlansTotal} plan(es) cargados` : 'Carga por Secretaría (simple, tabla o CSV)',
        icon: 'file-text',
      },
      {
        id: 'review',
        title: 'Aprobación Junta Local',
        subtitle: data ? `${data.kpis.workPlansPendingReview} plan(es) pendientes` : 'Cruces simultáneos, aprobación y acta',
        icon: 'calendar-check',
      },
    ];
  });

  protected readonly allEntries = computed<readonly CalendarEntry[]>(() => {
    const data = this.overview();
    if (!data) return [];
    return toCalendarEntries(
      data.events,
      data.proposedItems,
      this.orderedDirectiveIds(),
      this.showProposed(),
    );
  });

  protected readonly filteredEntries = computed<readonly CalendarEntry[]>(() => {
    const dirSet = new Set(this.selectedDirectiveIds());
    const spaceId = this.selectedSpaceId();
    const query = normalizeSearch(this.searchQuery());

    return this.allEntries().filter((entry) => {
      if (!dirSet.has(entry.directiveId)) {
        return false;
      }
      if (spaceId !== null && entry.spaceId !== spaceId) {
        return false;
      }
      if (query.length > 0) {
        const haystack = normalizeSearch(
          `${entry.title} ${entry.directiveName} ${entry.spaceName ?? ''} ${entry.externalLocation ?? ''}`,
        );
        if (!haystack.includes(query)) {
          return false;
        }
      }
      return true;
    });
  });

  protected readonly periodHeading = computed(() => {
    const mode = this.viewMode();
    if (mode === 'year' || mode === 'agenda') {
      return `Vigencia ${this.year()}`;
    }
    if (mode === 'month') {
      return `${MONTH_NAMES_ES[this.focusedMonth()] ?? ''} de ${this.year()}`;
    }
    if (mode === 'day') {
      return formatLongDateEs(this.anchorDate());
    }
    const monday = mondayOfWeekIso(this.anchorDate());
    const sunday = addDaysIso(monday, 6);
    return `Semana ${monday} a ${sunday}`;
  });

  constructor() {
    effect(() => {
      const congId = this.auth.tenant().congregationId;
      const targetYear = this.year();
      if (congId === null) {
        untracked(() => this.overview.set(null));
        return;
      }
      untracked(() => void this.loadOverview(targetYear));
    });
  }

  protected scheduleStatusMeta(status: AnnualScheduleStatus) {
    return SCHEDULE_STATUS_META[status];
  }

  protected onTabChange(tabId: string): void {
    if (tabId === 'calendar' || tabId === 'plans' || tabId === 'review') {
      this.activeTab.set(tabId);
    }
  }

  protected onViewModeChange(mode: string): void {
    if (mode === 'year' || mode === 'month' || mode === 'week' || mode === 'day' || mode === 'agenda') {
      this.viewMode.set(mode);
    }
  }

  protected changeYear(nextYear: number): void {
    this.year.set(nextYear);
    const currentDay = this.anchorDate().slice(8, 10);
    const monthStr = String(this.focusedMonth() + 1).padStart(2, '0');
    const safeDay = Number(currentDay) > 28 ? '28' : currentDay;
    this.anchorDate.set(`${nextYear}-${monthStr}-${safeDay}`);
    this.directivesFilterInitialized = false;
  }

  protected goToToday(): void {
    const todayYear = Number(this.todayIso.slice(0, 4));
    const todayMonth = Number(this.todayIso.slice(5, 7)) - 1;
    this.year.set(todayYear);
    this.focusedMonth.set(todayMonth);
    this.anchorDate.set(this.todayIso);
    this.selectedDate.set(this.todayIso);
  }

  protected stepPeriod(delta: -1 | 1): void {
    const mode = this.viewMode();
    if (mode === 'year' || mode === 'agenda') {
      this.changeYear(this.year() + delta);
      return;
    }
    if (mode === 'month') {
      let nextMonth = this.focusedMonth() + delta;
      let nextYear = this.year();
      if (nextMonth < 0) {
        nextMonth = 11;
        nextYear -= 1;
      } else if (nextMonth > 11) {
        nextMonth = 0;
        nextYear += 1;
      }
      this.focusedMonth.set(nextMonth);
      if (nextYear !== this.year()) {
        this.year.set(nextYear);
      }
      this.anchorDate.set(`${nextYear}-${String(nextMonth + 1).padStart(2, '0')}-01`);
      return;
    }

    const daysStep = mode === 'week' ? 7 * delta : delta;
    const nextIso = addDaysIso(this.anchorDate(), daysStep);
    this.anchorDate.set(nextIso);
    this.selectedDate.set(nextIso);
    this.focusedMonth.set(Number(nextIso.slice(5, 7)) - 1);
    const nextYear = Number(nextIso.slice(0, 4));
    if (nextYear !== this.year()) {
      this.year.set(nextYear);
    }
  }

  protected openMonth(monthIndex: number): void {
    this.focusedMonth.set(monthIndex);
    this.anchorDate.set(`${this.year()}-${String(monthIndex + 1).padStart(2, '0')}-01`);
    this.viewMode.set('month');
  }

  protected openDayDrawer(isoDate: string): void {
    this.selectedDate.set(isoDate);
    this.drawerOpen.set(true);
  }

  protected openCreateEvent(): void {
    if (!this.canManage() || this.isScheduleClosed()) return;
    this.eventModalMode.set('create');
    this.editingEvent.set(null);
    this.modalDirectiveId.set(
      this.selectedDirectiveIds().length === 1 ? this.selectedDirectiveIds()[0] : null,
    );
    this.modalDateIso.set(this.selectedDate() ?? `${this.year()}-01-15`);
    this.modalStartMinute.set(null);
    this.modalEndMinute.set(null);
    this.eventModalOpen.set(true);
  }

  protected openCreateOnDate(isoDate: string): void {
    if (!this.canManage() || this.isScheduleClosed()) {
      this.openDayDrawer(isoDate);
      return;
    }
    this.selectedDate.set(isoDate);
    this.eventModalMode.set('create');
    this.editingEvent.set(null);
    this.modalDirectiveId.set(
      this.selectedDirectiveIds().length === 1 ? this.selectedDirectiveIds()[0] : null,
    );
    this.modalDateIso.set(isoDate);
    this.modalStartMinute.set(19 * 60);
    this.modalEndMinute.set(21 * 60);
    this.eventModalOpen.set(true);
  }

  protected openCreateOnSlot(slot: QuickSlotRequest): void {
    this.selectedDate.set(slot.isoDate);
    this.eventModalMode.set('create');
    this.editingEvent.set(null);
    this.modalDirectiveId.set(
      this.selectedDirectiveIds().length === 1 ? this.selectedDirectiveIds()[0] : null,
    );
    this.modalDateIso.set(slot.isoDate);
    this.modalStartMinute.set(slot.startMinute);
    this.modalEndMinute.set(slot.endMinute);
    this.eventModalOpen.set(true);
  }

  protected openLoadPlanTab(): void {
    this.focusedPlanDirectiveId.set(
      this.selectedDirectiveIds().length === 1 ? this.selectedDirectiveIds()[0] : null,
    );
    this.activeTab.set('plans');
  }

  protected onEntryClicked(entry: CalendarEntry): void {
    if (entry.eventRef) {
      this.detailEventId.set(entry.eventRef.id);
      this.detailFallbackEvent.set(entry.eventRef);
      this.detailModalOpen.set(true);
      return;
    }
    if (entry.proposedRef) {
      this.focusedPlanDirectiveId.set(entry.proposedRef.directiveId);
      const pendingReview =
        entry.proposedRef.workPlanStatus === 'PENDING_REVIEW' ||
        entry.proposedRef.workPlanStatus === 'UNDER_REVIEW';
      this.activeTab.set(pendingReview && this.canApprove() ? 'review' : 'plans');
    }
  }

  protected onDrawerEntrySelected(entry: CalendarEntry): void {
    this.drawerOpen.set(false);
    this.onEntryClicked(entry);
  }

  protected onDrawerQuickCreate(isoDate: string): void {
    this.drawerOpen.set(false);
    this.openCreateOnDate(isoDate);
  }

  protected onDragMoveRequested(req: DragDropMoveRequest): void {
    if (!req.entry.eventRef || !this.canManage() || this.isScheduleClosed()) return;
    this.openMoveEvent(req.entry.eventRef, req.targetDateIso);
  }

  protected openEditEvent(event: ScheduleEvent): void {
    this.eventModalMode.set('edit');
    this.editingEvent.set(event);
    this.modalDirectiveId.set(event.directiveId);
    this.modalDateIso.set(null);
    this.modalStartMinute.set(event.startMinute);
    this.modalEndMinute.set(event.endMinute);
    this.eventModalOpen.set(true);
  }

  protected openMoveEvent(event: ScheduleEvent, targetDateIso: string | null = null): void {
    this.eventModalMode.set('move');
    this.editingEvent.set(event);
    this.modalDirectiveId.set(event.directiveId);
    this.modalDateIso.set(targetDateIso);
    this.modalStartMinute.set(event.startMinute);
    this.modalEndMinute.set(event.endMinute);
    this.eventModalOpen.set(true);
  }

  protected async onEventsSaved(): Promise<void> {
    this.bannerMessage.set('Cronograma actualizado correctamente.');
    await this.reloadOverview();
  }

  protected async onEventCancelled(): Promise<void> {
    this.bannerMessage.set('Actividad cancelada en el cronograma.');
    await this.reloadOverview();
  }

  protected async confirmApproveSchedule(): Promise<void> {
    await this.transitionScheduleStatus('APPROVED', nullableText(this.approvalActaDraft));
    this.showApproveBar.set(false);
  }

  protected async transitionScheduleStatus(
    status: AnnualScheduleStatus,
    approvalActaRef: string | null = null,
  ): Promise<void> {
    this.changingStatus.set(true);
    this.error.set(null);
    this.bannerMessage.set(null);
    try {
      await firstValueFrom(
        this.repository.changeScheduleStatus(this.year(), { status, approvalActaRef }),
      );
      this.bannerMessage.set(`Estado del cronograma ${this.year()} actualizado a "${SCHEDULE_STATUS_META[status].label}".`);
      await this.reloadOverview();
    } catch (err) {
      this.error.set(userMessage(err));
    } finally {
      this.changingStatus.set(false);
    }
  }

  protected async exportSchedule(format: ExportFormat): Promise<void> {
    const dirIds = this.selectedDirectiveIds();
    const singleDirectiveId = dirIds.length === 1 ? dirIds[0] : null;
    const yr = this.year();

    this.exporting.set(true);
    this.error.set(null);
    try {
      if (format === 'csv') {
        const blob = await firstValueFrom(this.repository.downloadCsv(yr, singleDirectiveId));
        this.fileDownload.save(blob, `cronograma-${yr}.csv`);
        return;
      }
      if (format === 'ics') {
        const blob = await firstValueFrom(this.repository.downloadIcs(yr, singleDirectiveId));
        this.fileDownload.save(blob, `cronograma-${yr}.ics`);
        return;
      }
      if (this.viewMode() === 'month') {
        const month = this.focusedMonth() + 1;
        const blob = await firstValueFrom(this.repository.downloadMonthlyPdf(yr, month, singleDirectiveId));
        this.fileDownload.save(blob, `cronograma-${yr}-${String(month).padStart(2, '0')}.pdf`);
        return;
      }
      const blob = await firstValueFrom(this.repository.downloadAnnualPdf(yr, singleDirectiveId));
      this.fileDownload.save(blob, `cronograma-anual-${yr}.pdf`);
    } catch (err) {
      this.error.set(userMessage(err));
    } finally {
      this.exporting.set(false);
    }
  }

  protected async reloadOverview(): Promise<void> {
    this.reviewRefreshToken.update((n) => n + 1);
    await this.loadOverview(this.year());
  }

  private async loadOverview(year: number): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const data = await firstValueFrom(this.repository.getOverview(year));
      this.overview.set(data);
      const validIds = new Set(data.directives.map((d) => d.id));
      if (!this.directivesFilterInitialized) {
        this.selectedDirectiveIds.set(data.directives.map((d) => d.id));
        this.directivesFilterInitialized = true;
      } else {
        const kept = this.selectedDirectiveIds().filter((id) => validIds.has(id));
        this.selectedDirectiveIds.set(kept.length > 0 ? kept : data.directives.map((d) => d.id));
      }
    } catch (err) {
      this.error.set(userMessage(err));
    } finally {
      this.loading.set(false);
    }
  }
}
