import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { userMessage } from '../../../core/errors/domain-error';
import { DialogComponent } from '../../../shared/ui/dialog.component';
import { IconComponent } from '../../../shared/ui/icon.component';
import { StatusBadgeComponent } from '../../../shared/ui/status-badge.component';
import { formatEntryTimeLabel, formatLongDateEs } from '../data/calendar-grid.helper';
import {
  BudgetLineRef,
  CATEGORY_LABELS,
  EVENT_STATUS_META,
  SCOPE_LABELS,
  ScheduleEvent,
  ScheduleEventDetail,
} from '../data/planning.models';
import { PlanningRepository } from '../data/planning.repository';

/** Shows full event metadata, simultaneous-event warnings, budget/attendance links, and revision history. */
@Component({
  selector: 'app-event-detail-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DialogComponent, FormsModule, IconComponent, RouterLink, StatusBadgeComponent],
  styles: `
    @use 'tokens' as *;

    .detail-meta {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
      gap: $space-3;
      padding: $space-3;
      background: $color-surface-2;
      border: 1px solid $color-border;
      border-radius: $radius-control;
    }

    .detail-meta__item {
      display: flex;
      flex-direction: column;
      gap: $space-1;
    }

    .detail-meta__label {
      font-size: $font-size-2xs;
      font-weight: $font-weight-bold;
      color: $color-ink-muted;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }

    .detail-meta__value {
      font-size: $font-size-sm;
      color: $color-ink;
    }

    .warning-panel {
      display: flex;
      flex-direction: column;
      gap: $space-2;
      padding: $space-3;
      background: $color-warning-soft;
      border: 1px solid color-mix(in srgb, #{$color-warning} 35%, transparent);
      border-radius: $radius-control;
      font-size: $font-size-xs;
    }

    .warning-panel ul {
      margin: 0;
      padding-left: $space-4;
    }

    .revisions-list {
      display: flex;
      flex-direction: column;
      gap: $space-2;
    }

    .revision-row {
      padding: $space-2 $space-3;
      border-left: 3px solid $color-primary;
      background: $color-surface-2;
      border-radius: 0 $radius-control $radius-control 0;
      font-size: $font-size-xs;
    }

    .cancel-panel {
      display: flex;
      flex-direction: column;
      gap: $space-2;
      padding: $space-3;
      background: $color-danger-soft;
      border: 1px solid $color-danger-border;
      border-radius: $radius-control;
    }
  `,
  template: `
    <app-dialog [(open)]="open" [title]="activeEvent()?.title ?? 'Detalle de actividad'" variant="wide">
      @if (loading()) {
        <p class="text-muted text-small">Cargando información completa de la actividad…</p>
      }

      @if (activeEvent(); as ev) {
        <div class="stack">
          <div class="cluster">
            <app-status-badge [label]="statusMeta(ev.status).label" [tone]="statusMeta(ev.status).tone" />
            <span class="badge">{{ ev.directiveName }}</span>
            <span class="badge">{{ categoryLabel(ev.category) }}</span>
            <span class="badge">{{ scopeLabel(ev.scope) }}</span>
            @if (ev.hasWarnings) {
              <span class="badge badge--warning">Con advertencia de simultaneidad</span>
            }
            @if (ev.seriesGroupId) {
              <span class="badge badge--info">Actividad recurrente</span>
            }
          </div>

          <div class="detail-meta">
            <div class="detail-meta__item">
              <span class="detail-meta__label">Fecha</span>
              <span class="detail-meta__value">
                {{ formatDate(ev.startsOn) }}
                @if (ev.endsOn !== ev.startsOn) {
                  → {{ formatDate(ev.endsOn) }}
                }
              </span>
            </div>

            <div class="detail-meta__item">
              <span class="detail-meta__label">Horario</span>
              <span class="detail-meta__value">{{ formatTime(ev) }}</span>
            </div>

            <div class="detail-meta__item">
              <span class="detail-meta__label">Espacio / Lugar</span>
              <span class="detail-meta__value">
                {{ ev.spaceName ?? ev.externalLocation ?? 'Sin lugar definido' }}
              </span>
            </div>

            <div class="detail-meta__item">
              <span class="detail-meta__label">Responsable</span>
              <span class="detail-meta__value">{{ ev.responsibleMemberName ?? 'Sin asignar' }}</span>
            </div>
          </div>

          @if (ev.description) {
            <div>
              <span class="detail-meta__label">Descripción</span>
              <p class="text-small">{{ ev.description }}</p>
            </div>
          }

          @if (linkedBudgetLine(); as budget) {
            <div class="detail-meta">
              <div class="detail-meta__item">
                <span class="detail-meta__label">Partida presupuestal vinculada</span>
                <span class="detail-meta__value">
                  {{ budget.fundName }} · {{ budget.accountCode }} {{ budget.accountName }}
                </span>
              </div>
            </div>
          }

          @if (ev.hasWarnings || ev.conflictNote || (detail()?.currentWarnings?.length ?? 0) > 0) {
            <div class="warning-panel">
              <strong>
                <app-icon name="alert" [size]="14" />
                Simultaneidad con otras actividades
              </strong>
              @if (ev.conflictNote) {
                <span>Nota operativa: {{ ev.conflictNote }}</span>
              }
              @if (detail()?.currentWarnings?.length) {
                <ul>
                  @for (w of detail()!.currentWarnings; track $index) {
                    <li>
                      <strong>{{ w.conflictingDirectiveName }}</strong>: {{ w.conflictingEventTitle }}
                      ({{ w.conflictingTimeRange }}) — {{ w.message }}
                    </li>
                  }
                </ul>
              }
            </div>
          }

          <div class="cluster">
            <a class="btn btn--soft btn--sm" routerLink="/attendance" (click)="open.set(false)">
              <app-icon name="calendar-check" [size]="15" />
              Ir a control de asistencia
            </a>
          </div>

          @if (detail()?.revisions?.length) {
            <div class="stack">
              <span class="detail-meta__label">Historial de reprogramaciones ({{ detail()!.revisions.length }})</span>
              <div class="revisions-list">
                @for (rev of detail()!.revisions; track rev.id) {
                  <div class="revision-row">
                    <strong>Revisión #{{ rev.revisionNumber }}</strong> ·
                    {{ rev.previousStartsOn }} → {{ rev.newStartsOn }} ·
                    Motivo: {{ rev.reason }}
                    @if (rev.changedByName) {
                      <span class="text-muted">({{ rev.changedByName }})</span>
                    }
                  </div>
                }
              </div>
            </div>
          }

          @if (showCancelForm()) {
            <div class="cancel-panel">
              <label for="cancel-reason-input" class="detail-meta__label">Motivo de cancelación *</label>
              <input
                id="cancel-reason-input"
                class="input"
                type="text"
                maxlength="255"
                [(ngModel)]="cancelReason"
                placeholder="Ej. Aplazado por asamblea extraordinaria"
              />
              <div class="cluster">
                <button type="button" class="btn btn--secondary btn--sm" (click)="showCancelForm.set(false)">
                  Volver
                </button>
                <button
                  type="button"
                  class="btn btn--danger btn--sm"
                  [disabled]="pendingCancel() || cancelReason.trim().length < 3"
                  (click)="confirmCancel()"
                >
                  {{ pendingCancel() ? 'Cancelando…' : 'Confirmar cancelación' }}
                </button>
              </div>
            </div>
          }

          @if (error()) {
            <div class="alert alert--danger" role="alert">{{ error() }}</div>
          }
        </div>
      }

      <div dialog-footer>
        <button type="button" class="btn btn--secondary" (click)="open.set(false)">Cerrar</button>
        @if (activeEvent(); as ev) {
          @if (canManage() && !scheduleClosed() && ev.status !== 'CANCELLED') {
            <button type="button" class="btn btn--secondary" (click)="openMove(ev)">Reprogramar</button>
            <button type="button" class="btn btn--primary" (click)="openEdit(ev)">Editar</button>
            @if (!showCancelForm()) {
              <button type="button" class="btn btn--danger-ghost" (click)="showCancelForm.set(true)">
                Cancelar actividad
              </button>
            }
          }
        }
      </div>
    </app-dialog>
  `,
})
export class EventDetailDialogComponent {
  private readonly repository = inject(PlanningRepository);

  readonly open = model(false);
  readonly eventId = input<number | null>(null);
  readonly fallbackEvent = input<ScheduleEvent | null>(null);
  readonly budgetLines = input<readonly BudgetLineRef[]>([]);
  readonly canManage = input(false);
  readonly scheduleClosed = input(false);

  readonly editRequested = output<ScheduleEvent>();
  readonly moveRequested = output<ScheduleEvent>();
  readonly cancelled = output<ScheduleEvent>();

  protected readonly loading = signal(false);
  protected readonly pendingCancel = signal(false);
  protected readonly showCancelForm = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly detail = signal<ScheduleEventDetail | null>(null);
  protected cancelReason = '';

  protected readonly activeEvent = computed<ScheduleEvent | null>(
    () => this.detail() ?? this.fallbackEvent(),
  );

  protected readonly linkedBudgetLine = computed<BudgetLineRef | null>(() => {
    const budgetId = this.activeEvent()?.budgetLineId;
    if (!budgetId) return null;
    return this.budgetLines().find((line) => line.id === budgetId) ?? null;
  });

  constructor() {
    effect(() => {
      const isOpen = this.open();
      const id = this.eventId();
      if (!isOpen || !id) {
        return;
      }

      untracked(() => {
        this.detail.set(null);
        this.error.set(null);
        this.showCancelForm.set(false);
        this.cancelReason = '';
        void this.loadDetail(id);
      });
    });
  }

  protected statusMeta(status: ScheduleEvent['status']) {
    return EVENT_STATUS_META[status];
  }

  protected categoryLabel(category: ScheduleEvent['category']): string {
    return CATEGORY_LABELS[category];
  }

  protected scopeLabel(scope: ScheduleEvent['scope']): string {
    return SCOPE_LABELS[scope];
  }

  protected formatDate(isoDate: string): string {
    return formatLongDateEs(isoDate);
  }

  protected formatTime(ev: ScheduleEvent): string {
    return formatEntryTimeLabel(ev);
  }

  protected openEdit(ev: ScheduleEvent): void {
    this.open.set(false);
    this.editRequested.emit(ev);
  }

  protected openMove(ev: ScheduleEvent): void {
    this.open.set(false);
    this.moveRequested.emit(ev);
  }

  protected async confirmCancel(): Promise<void> {
    const ev = this.activeEvent();
    const reason = this.cancelReason.trim();
    if (!ev || reason.length < 3) {
      return;
    }

    this.pendingCancel.set(true);
    this.error.set(null);
    try {
      const updated = await firstValueFrom(this.repository.cancelEvent(ev.id, reason));
      this.cancelled.emit(updated);
      this.open.set(false);
    } catch (err) {
      this.error.set(userMessage(err));
    } finally {
      this.pendingCancel.set(false);
    }
  }

  private async loadDetail(id: number): Promise<void> {
    this.loading.set(true);
    try {
      const result = await firstValueFrom(this.repository.getEventDetail(id));
      this.detail.set(result);
    } catch (err) {
      this.error.set(userMessage(err));
    } finally {
      this.loading.set(false);
    }
  }
}
