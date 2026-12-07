import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { userMessage } from '../../../core/errors/domain-error';
import { bogotaTodayIso } from '../../../core/time/bogota-date';
import { CustomTooltipDirective } from '../../../shared/ui/custom-tooltip.directive';
import { EmptyStateComponent } from '../../../shared/ui/feedback.components';
import { IconComponent } from '../../../shared/ui/icon.component';
import { SearchableSelectComponent, SearchableSelectOption } from '../../../shared/ui/searchable-select.component';
import { SegmentedControlComponent, SegmentOption } from '../../../shared/ui/segmented-control.component';
import { StatusBadgeComponent } from '../../../shared/ui/status-badge.component';
import { formatMinuteLabel } from '../data/calendar-grid.helper';
import {
  CATEGORY_LABELS,
  CongregationSpace,
  DELIVERY_CHANNEL_LABELS,
  DirectiveRef,
  DirectiveWorkPlanDetail,
  DirectiveWorkPlanSummary,
  SaveWorkPlanItemInput,
  ScheduleEventCategory,
  ScheduleEventScope,
  WORK_PLAN_ITEM_STATUS_META,
  WORK_PLAN_STATUS_META,
  WorkPlanDeliveryChannel,
  WorkPlanItem,
} from '../data/planning.models';
import { PlanningRepository } from '../data/planning.repository';
import {
  CATEGORY_OPTIONS,
  DELIVERY_CHANNEL_OPTIONS,
  minuteToTimeString,
  nullableText,
  SCOPE_OPTIONS,
  timeStringToMinute,
} from '../data/planning-ui.helper';
import { WorkPlanImportDialogComponent } from './work-plan-import-dialog.component';

type CaptureMode = 'single' | 'batch' | 'csv';

interface BatchRowDraft {
  readonly rowId: number;
  title: string;
  category: ScheduleEventCategory;
  scope: ScheduleEventScope;
  proposedStartsOn: string;
  isAllDay: boolean;
  startTime: string;
  endTime: string;
  preferredSpaceId: number | null;
}

/**
 * Secretaría workspace for registering directive work plans received via physical paper,
 * Word/PDF, Excel, WhatsApp, email, or board meeting (directives have no system login).
 */
@Component({
  selector: 'app-work-plans-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CustomTooltipDirective,
    EmptyStateComponent,
    FormsModule,
    IconComponent,
    SearchableSelectComponent,
    SegmentedControlComponent,
    StatusBadgeComponent,
    WorkPlanImportDialogComponent,
  ],
  styles: `
    @use 'tokens' as *;
    @use 'mixins' as *;

    .wp-layout {
      display: grid;
      grid-template-columns: 1fr;
      gap: $space-4;

      @include from($breakpoint-lg) {
        grid-template-columns: 18rem minmax(0, 1fr);
        align-items: start;
      }
    }

    .wp-directives {
      display: flex;
      flex-direction: column;
      gap: $space-2;
    }

    .wp-dir-btn {
      display: flex;
      flex-direction: column;
      gap: $space-1;
      width: 100%;
      padding: $space-2 + 0.125rem $space-3;
      border: 1px solid $color-border;
      border-radius: $radius-control;
      background: $color-surface;
      text-align: left;
      cursor: pointer;

      &:hover {
        background: $color-surface-2;
      }

      &--active {
        border-color: $color-primary;
        background: $color-primary-soft;
      }
    }

    .wp-dir-btn__top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: $space-2;
    }

    .wp-meta-box {
      padding: $space-3;
      background: $color-surface-2;
      border: 1px solid $color-border;
      border-radius: $radius-control;
    }

    .batch-table input,
    .batch-table app-searchable-select {
      min-width: 7.5rem;
    }

    .batch-table .title-col {
      min-width: 12rem;
    }

    .row-actions {
      display: flex;
      align-items: center;
      gap: $space-1;
    }
  `,
  template: `
    <div class="wp-layout">
      <aside class="card stack" aria-label="Directivas y recepción de planes">
        <div class="stack">
          <strong>Directivas de la sede ({{ directives().length }})</strong>
          <p class="text-small text-muted">
            Las directivas entregan su plan externamente y Secretaría lo carga o importa aquí.
          </p>
        </div>

        <div class="wp-directives">
          @for (dir of directives(); track dir.id) {
            @let plan = planForDirective(dir.id);
            <button
              type="button"
              class="wp-dir-btn"
              [class.wp-dir-btn--active]="selectedDirectiveId() === dir.id"
              (click)="selectDirective(dir.id)"
            >
              <span class="wp-dir-btn__top">
                <strong>{{ dir.name }}</strong>
                @if (plan) {
                  <span class="badge">{{ plan.counts.total }} ítems</span>
                } @else {
                  <span class="badge">Sin cargar</span>
                }
              </span>
              @if (plan) {
                <app-status-badge [label]="planStatusMeta(plan.status).label" [tone]="planStatusMeta(plan.status).tone" />
              } @else {
                <span class="text-small text-muted">Pendiente de recepción</span>
              }
            </button>
          } @empty {
            <p class="text-small text-muted">No hay directivas activas registradas en la sede.</p>
          }
        </div>
      </aside>

      <section class="card stack" aria-label="Detalle del plan de trabajo">
        @if (!selectedDirective()) {
          <app-empty-state
            title="Selecciona una directiva"
            description="Elige una directiva en el panel izquierdo para cargar sus actividades propuestas."
          />
        } @else {
          <div class="card__header">
            <div class="stack">
              <div class="cluster">
                <h2 class="card__title">{{ selectedDirective()!.name }} · Plan {{ year() }}</h2>
                @if (planDetail(); as plan) {
                  <app-status-badge [label]="planStatusMeta(plan.status).label" [tone]="planStatusMeta(plan.status).tone" />
                }
              </div>
              @if (planDetail()?.receivedChannel) {
                <span class="text-small text-muted">
                  Canal: {{ channelLabel(planDetail()!.receivedChannel!) }}
                  @if (planDetail()?.presenterLabel) {
                    · Entregado por: {{ planDetail()!.presenterLabel }}
                  }
                  @if (planDetail()?.receivedOn) {
                    · Recibido el {{ planDetail()!.receivedOn }}
                  }
                </span>
              }
            </div>

            @if (planDetail() && canSubmitForReview()) {
              <button
                type="button"
                class="btn btn--primary btn--sm"
                [disabled]="saving()"
                (click)="submitPlanForReview()"
              >
                <app-icon name="check" [size]="15" />
                Radicar plan para Junta Local
              </button>
            }
          </div>

          <div class="wp-meta-box stack">
            <strong>Datos de recepción (Secretaría)</strong>
            <div class="form-grid">
              <div class="field">
                <label for="wp-channel">Medio de entrega</label>
                <app-searchable-select
                  selectId="wp-channel"
                  [options]="channelOptions"
                  [value]="metaChannel()"
                  [disabled]="!canEditPlan()"
                  (valueChange)="metaChannel.set($event)"
                />
              </div>

              <div class="field">
                <label for="wp-received-on">Fecha de entrega</label>
                <input
                  id="wp-received-on"
                  class="input"
                  type="date"
                  [disabled]="!canEditPlan()"
                  [(ngModel)]="metaReceivedOn"
                />
              </div>
            </div>

            <div class="form-grid">
              <div class="field">
                <label for="wp-presenter">Persona o contacto que entregó el plan</label>
                <input
                  id="wp-presenter"
                  class="input"
                  type="text"
                  maxlength="120"
                  [disabled]="!canEditPlan()"
                  [(ngModel)]="metaPresenterLabel"
                  placeholder="Ej. Presidenta de Damas / Secretario de Jóvenes"
                />
              </div>

              <div class="field">
                <label for="wp-objective">Objetivo anual de la directiva</label>
                <input
                  id="wp-objective"
                  class="input"
                  type="text"
                  maxlength="1000"
                  [disabled]="!canEditPlan()"
                  [(ngModel)]="metaObjective"
                  placeholder="Propósito ministerial de la vigencia"
                />
              </div>
            </div>

            @if (canEditPlan()) {
              <div class="cluster">
                <button type="button" class="btn btn--secondary btn--sm" [disabled]="saving()" (click)="savePlanHeader()">
                  {{ planDetail() ? 'Actualizar datos de recepción' : 'Inicializar plan del año' }}
                </button>
              </div>
            }
          </div>

          @if (statusMessage()) {
            <div class="alert alert--success" role="status">{{ statusMessage() }}</div>
          }

          @if (error()) {
            <div class="alert alert--danger" role="alert">{{ error() }}</div>
          }

          @if (canEditPlan()) {
            <div class="stack">
              <div class="cluster">
                <strong>Cargar actividades al plan</strong>
                <app-segmented-control
                  ariaLabel="Modo de captura del plan"
                  [options]="captureModeOptions"
                  [value]="captureMode()"
                  (valueChange)="onCaptureModeChange($event)"
                />
              </div>

              @if (captureMode() === 'single') {
                <div class="wp-meta-box stack">
                  <div class="cluster">
                    <strong>{{ editingItemId() ? 'Editando actividad del plan' : 'Agregar actividad individual' }}</strong>
                    @if (editingItemId()) {
                      <button type="button" class="btn btn--ghost btn--sm" (click)="cancelItemEdit()">
                        Cancelar edición
                      </button>
                    }
                  </div>

                  <div class="form-grid">
                    <div class="field">
                      <label for="wpi-title">Título de la actividad *</label>
                      <input
                        id="wpi-title"
                        class="input"
                        type="text"
                        maxlength="160"
                        [(ngModel)]="singleDraft.title"
                        placeholder="Ej. Retiro espiritual anual"
                      />
                    </div>

                    <div class="field">
                      <label for="wpi-category">Categoría</label>
                      <app-searchable-select
                        selectId="wpi-category"
                        [options]="categoryOptions"
                        [value]="singleDraft.category"
                        (valueChange)="singleDraft.category = $event"
                      />
                    </div>
                  </div>

                  <div class="form-grid">
                    <div class="field">
                      <label for="wpi-start">Fecha de inicio *</label>
                      <input id="wpi-start" class="input" type="date" [(ngModel)]="singleDraft.proposedStartsOn" />
                    </div>

                    <div class="field">
                      <label for="wpi-end">Fecha de fin *</label>
                      <input id="wpi-end" class="input" type="date" [(ngModel)]="singleDraft.proposedEndsOn" />
                    </div>
                  </div>

                  <div class="cluster">
                    <label class="checkbox" for="wpi-all-day">
                      <input id="wpi-all-day" type="checkbox" [(ngModel)]="singleDraft.isAllDay" />
                      <span>Todo el día</span>
                    </label>
                  </div>

                  @if (!singleDraft.isAllDay) {
                    <div class="form-grid">
                      <div class="field">
                        <label for="wpi-start-time">Hora inicio</label>
                        <input id="wpi-start-time" class="input" type="time" [(ngModel)]="singleDraft.startTime" />
                      </div>
                      <div class="field">
                        <label for="wpi-end-time">Hora fin</label>
                        <input id="wpi-end-time" class="input" type="time" [(ngModel)]="singleDraft.endTime" />
                      </div>
                    </div>
                  }

                  <div class="form-grid">
                    <div class="field">
                      <label for="wpi-scope">Alcance</label>
                      <app-searchable-select
                        selectId="wpi-scope"
                        [options]="scopeOptions"
                        [value]="singleDraft.scope"
                        (valueChange)="singleDraft.scope = $event"
                      />
                    </div>

                    <div class="field">
                      <label for="wpi-space">Espacio sugerido</label>
                      <app-searchable-select
                        selectId="wpi-space"
                        [options]="spaceOptions()"
                        [value]="singleDraft.preferredSpaceId"
                        [clearable]="true"
                        placeholder="Cualquiera / por definir"
                        (valueChange)="singleDraft.preferredSpaceId = $event"
                      />
                    </div>
                  </div>

                  <div class="form-grid">
                    <div class="field">
                      <label for="wpi-budget">Presupuesto estimado (COP)</label>
                      <input id="wpi-budget" class="input" type="number" min="0" [(ngModel)]="singleDraft.estimatedBudget" />
                    </div>

                    <div class="field">
                      <label for="wpi-desc">Notas o requerimiento</label>
                      <input
                        id="wpi-desc"
                        class="input"
                        type="text"
                        maxlength="500"
                        [(ngModel)]="singleDraft.description"
                        placeholder="Ej. Sonido, refrigerio o predicador invitado"
                      />
                    </div>
                  </div>

                  <div class="cluster">
                    <button
                      type="button"
                      class="btn btn--primary btn--sm"
                      [disabled]="saving() || singleDraft.title.trim().length < 2"
                      (click)="saveSingleItem()"
                    >
                      {{ editingItemId() ? 'Guardar actividad' : 'Agregar al plan' }}
                    </button>
                  </div>
                </div>
              } @else if (captureMode() === 'batch') {
                <div class="wp-meta-box stack">
                  <div class="cluster">
                    <strong>Carga rápida en tabla (ideal al transcribir actas impresas o PDFs)</strong>
                    <button type="button" class="btn btn--secondary btn--sm" (click)="addBatchRow()">
                      <app-icon name="plus" [size]="14" />
                      Agregar fila
                    </button>
                  </div>

                  <div class="table-wrap">
                    <table class="table batch-table">
                      <thead>
                        <tr>
                          <th>Título *</th>
                          <th>Fecha *</th>
                          <th>Todo el día</th>
                          <th>Inicio</th>
                          <th>Fin</th>
                          <th>Espacio</th>
                          <th>Categoría</th>
                          <th></th>
                        </tr>
                      </thead>
                      <tbody>
                        @for (row of batchRows(); track row.rowId; let idx = $index) {
                          <tr>
                            <td class="title-col">
                              <input
                                class="input"
                                type="text"
                                [(ngModel)]="row.title"
                                (ngModelChange)="touchBatchRows()"
                                placeholder="Nombre de la actividad"
                              />
                            </td>
                            <td>
                              <input
                                class="input"
                                type="date"
                                [(ngModel)]="row.proposedStartsOn"
                                (ngModelChange)="touchBatchRows()"
                              />
                            </td>
                            <td>
                              <input type="checkbox" [(ngModel)]="row.isAllDay" aria-label="Todo el día" />
                            </td>
                            <td>
                              <input class="input" type="time" [(ngModel)]="row.startTime" [disabled]="row.isAllDay" />
                            </td>
                            <td>
                              <input class="input" type="time" [(ngModel)]="row.endTime" [disabled]="row.isAllDay" />
                            </td>
                            <td>
                              <app-searchable-select
                                [options]="spaceOptions()"
                                [value]="row.preferredSpaceId"
                                [clearable]="true"
                                placeholder="Espacio"
                                (valueChange)="row.preferredSpaceId = $event"
                              />
                            </td>
                            <td>
                              <app-searchable-select
                                [options]="categoryOptions"
                                [value]="row.category"
                                (valueChange)="row.category = $event"
                              />
                            </td>
                            <td>
                              <button
                                type="button"
                                class="btn btn--ghost btn--icon btn--sm"
                                appCustomTooltip="Quitar fila"
                                aria-label="Quitar fila"
                                (click)="removeBatchRow(row.rowId)"
                              >
                                <app-icon name="trash" [size]="15" />
                              </button>
                            </td>
                          </tr>
                        }
                      </tbody>
                    </table>
                  </div>

                  <div class="cluster">
                    <button
                      type="button"
                      class="btn btn--primary btn--sm"
                      [disabled]="saving() || batchValidCount() === 0"
                      (click)="saveBatchRows()"
                    >
                      Guardar {{ batchValidCount() }} actividad(es) en el plan
                    </button>
                  </div>
                </div>
              } @else {
                <div class="wp-meta-box cluster">
                  <p class="text-small text-muted">
                    Carga masiva desde archivo CSV o filas copiadas de Excel. Si aún no existe el plan del año, se creará automáticamente antes de importar.
                  </p>
                  <button type="button" class="btn btn--primary btn--sm" [disabled]="saving()" (click)="openImportModal()">
                    <app-icon name="upload" [size]="15" />
                    Abrir asistente CSV / Excel
                  </button>
                </div>
              }
            </div>
          }

          <div class="stack">
            <strong>Actividades registradas en el plan ({{ planDetail()?.items?.length ?? 0 }})</strong>

            @if (!planDetail() || planDetail()!.items.length === 0) {
              <p class="text-small text-muted">
                Aún no hay actividades cargadas en este plan para {{ year() }}.
              </p>
            } @else {
              <div class="table-wrap">
                <table class="table">
                  <thead>
                    <tr>
                      <th>Actividad</th>
                      <th>Fecha y horario</th>
                      <th>Espacio</th>
                      <th>Estado Junta</th>
                      <th>Observación</th>
                      @if (canEditPlan()) {
                        <th class="text-right">Acciones</th>
                      }
                    </tr>
                  </thead>
                  <tbody>
                    @for (item of planDetail()!.items; track item.id) {
                      <tr>
                        <td>
                          <strong>{{ item.title }}</strong>
                          <div class="text-small text-muted">{{ categoryLabel(item.category) }}</div>
                        </td>
                        <td>
                          <div>{{ item.proposedStartsOn }}</div>
                          <div class="text-small text-muted">{{ formatItemTime(item) }}</div>
                        </td>
                        <td>{{ item.preferredSpaceName ?? 'Por definir' }}</td>
                        <td>
                          <app-status-badge [label]="itemStatusMeta(item.status).label" [tone]="itemStatusMeta(item.status).tone" />
                        </td>
                        <td class="text-small text-muted">{{ item.decisionComment ?? '—' }}</td>
                        @if (canEditPlan()) {
                          <td class="text-right">
                            @if (isItemEditable(item)) {
                              <div class="row-actions">
                                <button
                                  type="button"
                                  class="btn btn--ghost btn--sm"
                                  (click)="startEditItem(item)"
                                >
                                  Editar
                                </button>
                                <button
                                  type="button"
                                  class="btn btn--ghost btn--icon btn--sm"
                                  appCustomTooltip="Eliminar ítem del plan"
                                  aria-label="Eliminar ítem del plan"
                                  (click)="removeItem(item)"
                                >
                                  <app-icon name="trash" [size]="15" />
                                </button>
                              </div>
                            }
                          </td>
                        }
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }
          </div>
        }
      </section>
    </div>

    <app-work-plan-import-dialog
      [(open)]="importModalOpen"
      [workPlanId]="planDetail()?.id ?? null"
      [directiveName]="selectedDirective()?.name ?? ''"
      (imported)="onCsvImported()"
    />
  `,
})
export class WorkPlansPanelComponent {
  private readonly repository = inject(PlanningRepository);

  readonly year = input.required<number>();
  readonly directives = input.required<readonly DirectiveRef[]>();
  readonly spaces = input.required<readonly CongregationSpace[]>();
  readonly workPlans = input.required<readonly DirectiveWorkPlanSummary[]>();
  readonly canManage = input(false);
  readonly scheduleClosed = input(false);
  readonly focusDirectiveId = input<number | null>(null);

  readonly changed = output<void>();

  protected readonly channelOptions = DELIVERY_CHANNEL_OPTIONS;
  protected readonly categoryOptions = CATEGORY_OPTIONS;
  protected readonly scopeOptions = SCOPE_OPTIONS;
  protected readonly captureModeOptions: readonly SegmentOption<CaptureMode>[] = [
    { value: 'single', label: 'Formulario simple' },
    { value: 'batch', label: 'Tabla rápida' },
    { value: 'csv', label: 'CSV / Excel' },
  ];

  protected readonly selectedDirectiveId = signal<number | null>(null);
  protected readonly planDetail = signal<DirectiveWorkPlanDetail | null>(null);
  protected readonly captureMode = signal<CaptureMode>('single');
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly statusMessage = signal<string | null>(null);
  protected readonly editingItemId = signal<number | null>(null);
  protected readonly importModalOpen = signal(false);

  protected readonly metaChannel = signal<WorkPlanDeliveryChannel>('DOCUMENT');
  protected metaReceivedOn = bogotaTodayIso();
  protected metaPresenterLabel = '';
  protected metaObjective = '';

  protected singleDraft = this.newSingleDraft();
  protected readonly batchRows = signal<BatchRowDraft[]>([this.newBatchRow(1), this.newBatchRow(2)]);
  private readonly batchVersion = signal(0);
  private nextBatchRowId = 3;

  protected readonly selectedDirective = computed(
    () => this.directives().find((d) => d.id === this.selectedDirectiveId()) ?? null,
  );

  protected readonly spaceOptions = computed<SearchableSelectOption<number | null>[]>(() =>
    this.spaces()
      .filter((s) => s.isActive)
      .map((s) => ({ value: s.id, label: s.name })),
  );

  protected readonly canEditPlan = computed(() => {
    if (!this.canManage() || this.scheduleClosed()) {
      return false;
    }
    const status = this.planDetail()?.status;
    return status !== 'CLOSED';
  });

  protected readonly canSubmitForReview = computed(() => {
    if (!this.canEditPlan()) return false;
    const plan = this.planDetail();
    if (!plan) return false;
    const isSubmittableStatus = plan.status === 'DRAFT' || plan.status === 'CHANGES_REQUESTED';
    const hasPendingItems = plan.items.some((i) => i.status === 'PROPOSED' || i.status === 'ADJUSTMENT_REQUESTED');
    return isSubmittableStatus && hasPendingItems;
  });

  protected readonly batchValidCount = computed(() => {
    this.batchVersion();
    return this.batchRows().filter((r) => r.title.trim().length >= 2 && r.proposedStartsOn.length === 10).length;
  });

  constructor() {
    effect(() => {
      const focusId = this.focusDirectiveId();
      const dirs = this.directives();
      const current = untracked(() => this.selectedDirectiveId());
      const targetId =
        focusId && dirs.some((d) => d.id === focusId)
          ? focusId
          : current && dirs.some((d) => d.id === current)
            ? current
            : (dirs[0]?.id ?? null);
      if (targetId !== current) {
        untracked(() => this.selectDirective(targetId));
      }
    });

    effect(() => {
      const yr = this.year();
      const dirId = this.selectedDirectiveId();
      const summaries = this.workPlans();
      untracked(() => {
        const match = summaries.find((p) => p.directiveId === dirId && p.year === yr);
        if (match) {
          void this.loadPlanDetail(match.id);
        } else {
          this.planDetail.set(null);
          this.resetMetaFields();
        }
      });
    });
  }

  protected planForDirective(directiveId: number): DirectiveWorkPlanSummary | null {
    return this.workPlans().find((p) => p.directiveId === directiveId) ?? null;
  }

  protected planStatusMeta(status: DirectiveWorkPlanSummary['status']) {
    return WORK_PLAN_STATUS_META[status];
  }

  protected itemStatusMeta(status: WorkPlanItem['status']) {
    return WORK_PLAN_ITEM_STATUS_META[status];
  }

  protected channelLabel(channel: WorkPlanDeliveryChannel): string {
    return DELIVERY_CHANNEL_LABELS[channel];
  }

  protected categoryLabel(category: ScheduleEventCategory): string {
    return CATEGORY_LABELS[category];
  }

  protected formatItemTime(item: WorkPlanItem): string {
    if (item.isAllDay) return 'Todo el día';
    return `${formatMinuteLabel(item.startMinute ?? 0)} – ${formatMinuteLabel(item.endMinute ?? 1440)}`;
  }

  protected isItemEditable(item: WorkPlanItem): boolean {
    return item.status === 'PROPOSED' || item.status === 'ADJUSTMENT_REQUESTED';
  }

  protected onCaptureModeChange(val: string): void {
    if (val === 'single' || val === 'batch' || val === 'csv') {
      this.captureMode.set(val);
    }
  }

  protected touchBatchRows(): void {
    this.batchVersion.update((n) => n + 1);
  }

  protected selectDirective(directiveId: number | null): void {
    this.selectedDirectiveId.set(directiveId);
    this.error.set(null);
    this.statusMessage.set(null);
    this.editingItemId.set(null);
    this.singleDraft = this.newSingleDraft();
  }

  protected addBatchRow(): void {
    const id = this.nextBatchRowId++;
    this.batchRows.update((rows) => [...rows, this.newBatchRow(id)]);
    this.touchBatchRows();
  }

  protected removeBatchRow(rowId: number): void {
    this.batchRows.update((rows) => (rows.length > 1 ? rows.filter((r) => r.rowId !== rowId) : rows));
    this.touchBatchRows();
  }

  protected async savePlanHeader(): Promise<void> {
    const dir = this.selectedDirective();
    if (!dir) return;
    this.saving.set(true);
    this.error.set(null);
    this.statusMessage.set(null);
    try {
      const detail = await firstValueFrom(
        this.repository.upsertWorkPlan({
          year: this.year(),
          directiveId: dir.id,
          directiveTermId: dir.activeTermId,
          receivedOn: nullableText(this.metaReceivedOn),
          receivedChannel: this.metaChannel(),
          presenterLabel: nullableText(this.metaPresenterLabel),
          objective: nullableText(this.metaObjective),
        }),
      );
      this.applyDetail(detail);
      this.statusMessage.set('Datos de recepción del plan guardados correctamente.');
      this.changed.emit();
    } catch (err) {
      this.error.set(userMessage(err));
    } finally {
      this.saving.set(false);
    }
  }

  protected async saveSingleItem(): Promise<void> {
    const dir = this.selectedDirective();
    if (!dir) return;
    const payload = this.buildSinglePayload();
    if (!payload) return;

    this.saving.set(true);
    this.error.set(null);
    this.statusMessage.set(null);
    try {
      const planId = await this.ensurePlanId(dir);
      const editId = this.editingItemId();
      if (editId) {
        await firstValueFrom(this.repository.updateWorkPlanItem(planId, editId, payload));
        this.statusMessage.set('Actividad del plan actualizada.');
      } else {
        await firstValueFrom(this.repository.addWorkPlanItem(planId, payload));
        this.statusMessage.set('Actividad agregada al plan.');
      }
      this.editingItemId.set(null);
      this.singleDraft = this.newSingleDraft();
      await this.loadPlanDetail(planId);
      this.changed.emit();
    } catch (err) {
      this.error.set(userMessage(err));
    } finally {
      this.saving.set(false);
    }
  }

  protected startEditItem(item: WorkPlanItem): void {
    this.captureMode.set('single');
    this.editingItemId.set(item.id);
    this.singleDraft = {
      title: item.title,
      description: item.description ?? '',
      category: item.category,
      scope: item.scope,
      proposedStartsOn: item.proposedStartsOn,
      proposedEndsOn: item.proposedEndsOn,
      isAllDay: item.isAllDay,
      startTime: minuteToTimeString(item.startMinute, '19:00'),
      endTime: minuteToTimeString(item.endMinute, '21:00'),
      preferredSpaceId: item.preferredSpaceId,
      estimatedBudget: item.estimatedBudget,
    };
  }

  protected cancelItemEdit(): void {
    this.editingItemId.set(null);
    this.singleDraft = this.newSingleDraft();
  }

  protected async removeItem(item: WorkPlanItem): Promise<void> {
    const planId = this.planDetail()?.id;
    if (!planId) return;
    this.saving.set(true);
    this.error.set(null);
    try {
      await firstValueFrom(this.repository.deleteWorkPlanItem(planId, item.id));
      await this.loadPlanDetail(planId);
      this.statusMessage.set(`Se eliminó "${item.title}" del plan.`);
      this.changed.emit();
    } catch (err) {
      this.error.set(userMessage(err));
    } finally {
      this.saving.set(false);
    }
  }

  protected async saveBatchRows(): Promise<void> {
    const dir = this.selectedDirective();
    if (!dir) return;
    const validInputs: SaveWorkPlanItemInput[] = [];
    for (const row of this.batchRows()) {
      if (row.title.trim().length < 2 || row.proposedStartsOn.length !== 10) continue;
      const startMin = row.isAllDay ? null : timeStringToMinute(row.startTime, 19 * 60);
      const endMin = row.isAllDay ? null : timeStringToMinute(row.endTime, 21 * 60);
      validInputs.push({
        title: row.title.trim(),
        category: row.category,
        scope: row.scope,
        proposedStartsOn: row.proposedStartsOn,
        proposedEndsOn: row.proposedStartsOn,
        isAllDay: row.isAllDay,
        startMinute: startMin,
        endMinute: endMin,
        preferredSpaceId: row.preferredSpaceId,
      });
    }
    if (validInputs.length === 0) return;

    this.saving.set(true);
    this.error.set(null);
    this.statusMessage.set(null);
    try {
      const planId = await this.ensurePlanId(dir);
      const res = await firstValueFrom(this.repository.addWorkPlanItemsBatch(planId, validInputs));
      this.batchRows.set([this.newBatchRow(this.nextBatchRowId++), this.newBatchRow(this.nextBatchRowId++)]);
      await this.loadPlanDetail(planId);
      this.statusMessage.set(
        `Tabla procesada: ${res.createdCount} creada(s) y ${res.skippedCount} omitida(s) por duplicidad.`,
      );
      this.changed.emit();
    } catch (err) {
      this.error.set(userMessage(err));
    } finally {
      this.saving.set(false);
    }
  }

  protected async openImportModal(): Promise<void> {
    const dir = this.selectedDirective();
    if (!dir) return;
    this.saving.set(true);
    this.error.set(null);
    try {
      await this.ensurePlanId(dir);
      this.importModalOpen.set(true);
    } catch (err) {
      this.error.set(userMessage(err));
    } finally {
      this.saving.set(false);
    }
  }

  protected async onCsvImported(): Promise<void> {
    const planId = this.planDetail()?.id;
    if (planId) {
      await this.loadPlanDetail(planId);
    }
    this.changed.emit();
  }

  protected async submitPlanForReview(): Promise<void> {
    const plan = this.planDetail();
    if (!plan) return;
    this.saving.set(true);
    this.error.set(null);
    this.statusMessage.set(null);
    try {
      const updated = await firstValueFrom(this.repository.submitWorkPlan(plan.id));
      this.applyDetail(updated);
      this.statusMessage.set('Plan radicado oficialmente para revisión y aprobación de la Junta Local.');
      this.changed.emit();
    } catch (err) {
      this.error.set(userMessage(err));
    } finally {
      this.saving.set(false);
    }
  }

  private async ensurePlanId(dir: DirectiveRef): Promise<number> {
    const existing = this.planDetail();
    if (existing && existing.directiveId === dir.id && existing.year === this.year()) {
      return existing.id;
    }
    const detail = await firstValueFrom(
      this.repository.upsertWorkPlan({
        year: this.year(),
        directiveId: dir.id,
        directiveTermId: dir.activeTermId,
        receivedOn: nullableText(this.metaReceivedOn),
        receivedChannel: this.metaChannel(),
        presenterLabel: nullableText(this.metaPresenterLabel),
        objective: nullableText(this.metaObjective),
      }),
    );
    this.applyDetail(detail);
    return detail.id;
  }

  private async loadPlanDetail(planId: number): Promise<void> {
    try {
      const detail = await firstValueFrom(this.repository.getWorkPlanDetail(planId));
      this.applyDetail(detail);
    } catch (err) {
      this.error.set(userMessage(err));
    }
  }

  private applyDetail(detail: DirectiveWorkPlanDetail): void {
    this.planDetail.set(detail);
    this.metaChannel.set(detail.receivedChannel ?? 'DOCUMENT');
    this.metaReceivedOn = detail.receivedOn ?? bogotaTodayIso();
    this.metaPresenterLabel = detail.presenterLabel ?? '';
    this.metaObjective = detail.objective ?? '';
  }

  private resetMetaFields(): void {
    this.metaChannel.set('DOCUMENT');
    this.metaReceivedOn = bogotaTodayIso();
    this.metaPresenterLabel = '';
    this.metaObjective = '';
  }

  private buildSinglePayload(): SaveWorkPlanItemInput | null {
    const d = this.singleDraft;
    if (d.proposedEndsOn < d.proposedStartsOn) {
      this.error.set('La fecha de fin del ítem no puede ser anterior a la de inicio.');
      return null;
    }
    const startMin = d.isAllDay ? null : timeStringToMinute(d.startTime, 19 * 60);
    const endMin = d.isAllDay ? null : timeStringToMinute(d.endTime, 21 * 60);
    if (!d.isAllDay && startMin !== null && endMin !== null && endMin <= startMin) {
      this.error.set('La hora de fin debe ser posterior a la hora de inicio.');
      return null;
    }
    return {
      title: d.title.trim(),
      description: nullableText(d.description),
      category: d.category,
      scope: d.scope,
      proposedStartsOn: d.proposedStartsOn,
      proposedEndsOn: d.proposedEndsOn,
      isAllDay: d.isAllDay,
      startMinute: startMin,
      endMinute: endMin,
      preferredSpaceId: d.preferredSpaceId,
      estimatedBudget: d.estimatedBudget !== null && Number(d.estimatedBudget) >= 0 ? Number(d.estimatedBudget) : null,
    };
  }

  private newSingleDraft() {
    const defaultDate = `${this.year()}-02-01`;
    return {
      title: '',
      description: '',
      category: 'SPECIAL_SERVICE' as ScheduleEventCategory,
      scope: 'CONGREGATION_WIDE' as ScheduleEventScope,
      proposedStartsOn: defaultDate,
      proposedEndsOn: defaultDate,
      isAllDay: false,
      startTime: '19:00',
      endTime: '21:00',
      preferredSpaceId: null as number | null,
      estimatedBudget: null as number | null,
    };
  }

  private newBatchRow(rowId: number): BatchRowDraft {
    return {
      rowId,
      title: '',
      category: 'SPECIAL_SERVICE',
      scope: 'CONGREGATION_WIDE',
      proposedStartsOn: `${this.year()}-02-01`,
      isAllDay: false,
      startTime: '19:00',
      endTime: '21:00',
      preferredSpaceId: null,
    };
  }
}
