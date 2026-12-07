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
import { DomainError, userMessage } from '../../../core/errors/domain-error';
import { EmptyStateComponent } from '../../../shared/ui/feedback.components';
import { IconComponent } from '../../../shared/ui/icon.component';
import { StatusBadgeComponent } from '../../../shared/ui/status-badge.component';
import { formatMinuteLabel } from '../data/calendar-grid.helper';
import {
  CATEGORY_LABELS,
  ConflictFinding,
  DELIVERY_CHANNEL_LABELS,
  ProposedCalendarItem,
  ReviewQueuePlan,
  WORK_PLAN_STATUS_META,
  WorkPlanDeliveryChannel,
  WorkPlanItem,
} from '../data/planning.models';
import { PlanningRepository } from '../data/planning.repository';
import { extractConflictWarnings, nullableText } from '../data/planning-ui.helper';

type ItemDecisionChoice = 'APPROVED' | 'ADJUSTMENT_REQUESTED' | 'REJECTED';

interface PlanReviewDraft {
  actaReference: string;
  reviewSummary: string;
  scheduleImmediately: boolean;
  acknowledgeWarnings: boolean;
  conflictNote: string;
  itemDecisions: Record<number, { decision: ItemDecisionChoice; comment: string }>;
  pendingWarnings: readonly ConflictFinding[];
}

/**
 * Junta Local board approval queue for reviewing directive work plans, resolving
 * simultaneous-event warnings with confirmation, and scheduling approved items.
 */
@Component({
  selector: 'app-board-review-queue',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [EmptyStateComponent, FormsModule, IconComponent, StatusBadgeComponent],
  styles: `
    @use 'tokens' as *;

    .queue-plan {
      display: flex;
      flex-direction: column;
      gap: $space-3;
    }

    .queue-item-findings {
      margin-top: $space-1;
      padding: $space-2;
      border-radius: $radius-control;
      background: $color-warning-soft;
      border: 1px solid color-mix(in srgb, #{$color-warning} 35%, transparent);
      font-size: $font-size-xs;
    }

    .queue-item-findings ul {
      margin: $space-1 0 0;
      padding-left: $space-4;
    }

    .decision-group {
      display: flex;
      flex-wrap: wrap;
      gap: $space-1;
    }

    .review-ack-box {
      padding: $space-3;
      border: 1px solid color-mix(in srgb, #{$color-warning} 35%, transparent);
      border-radius: $radius-control;
      background: $color-warning-soft;
      display: flex;
      flex-direction: column;
      gap: $space-2;
    }
  `,
  template: `
    <div class="stack">
      <div class="cluster">
        <button type="button" class="btn btn--secondary btn--sm" [disabled]="loading()" (click)="reloadQueue()">
          <app-icon name="refresh" [size]="15" />
          {{ loading() ? 'Actualizando cola…' : 'Actualizar cola de aprobación' }}
        </button>
        <span class="badge badge--info">{{ queue().length }} plan(es) radicados</span>
        @if (totalWarningsInQueue() > 0) {
          <span class="badge badge--warning">{{ totalWarningsInQueue() }} ítem(s) con advertencias de simultaneidad</span>
        }
      </div>

      @if (feedback()) {
        <div class="alert alert--success" role="status">{{ feedback() }}</div>
      }

      @if (error()) {
        <div class="alert alert--danger" role="alert">{{ error() }}</div>
      }

      @if (queue().length === 0 && !loading()) {
        <app-empty-state
          title="No hay planes radicados pendientes de Junta"
          description="Cuando Secretaría radique un plan en 'Planes de Directivas', aparecerá aquí con su análisis automático de simultaneidad."
        />
      }

      @for (entry of queue(); track entry.plan.id) {
        @let draft = draftFor(entry);
        <article class="card queue-plan">
          <div class="card__header">
            <div class="stack">
              <div class="cluster">
                <h2 class="card__title">{{ entry.plan.directiveName }} · Plan {{ year() }}</h2>
                <app-status-badge [label]="planStatusMeta(entry.plan.status).label" [tone]="planStatusMeta(entry.plan.status).tone" />
                @if (entry.warningItemsCount > 0) {
                  <span class="badge badge--warning">
                    {{ entry.warningItemsCount }} con simultaneidad
                  </span>
                }
              </div>
              @if (entry.plan.receivedChannel) {
                <span class="text-small text-muted">
                  Entregado vía {{ channelLabel(entry.plan.receivedChannel) }}
                  @if (entry.plan.presenterLabel) {
                    · {{ entry.plan.presenterLabel }}
                  }
                </span>
              }
            </div>

            @if (canApprove() && !scheduleClosed()) {
              <button type="button" class="btn btn--soft btn--sm" (click)="markAllApproved(entry)">
                <app-icon name="check" [size]="15" />
                Marcar todo como Aprobado
              </button>
            }
          </div>

          <div class="table-wrap">
            <table class="table">
              <thead>
                <tr>
                  <th>Actividad propuesta</th>
                  <th>Fecha / Horario</th>
                  <th>Espacio / Alcance</th>
                  <th>Cruce / Simultaneidad</th>
                  @if (canApprove() && !scheduleClosed()) {
                    <th>Decisión de Junta</th>
                    <th>Acta / Comentario</th>
                  }
                </tr>
              </thead>
              <tbody>
                @for (row of entry.items; track row.item.id) {
                  @let itemDecision = draft.itemDecisions[row.item.id];
                  <tr>
                    <td>
                      <strong>{{ row.item.title }}</strong>
                      <div class="text-small text-muted">{{ categoryLabel(row.item.category) }}</div>
                    </td>
                    <td>
                      <div>{{ row.item.proposedStartsOn }}</div>
                      <div class="text-small text-muted">{{ formatItemTime(row.item) }}</div>
                    </td>
                    <td>{{ row.item.preferredSpaceName ?? 'Por definir' }}</td>
                    <td>
                      @if (row.findings.length === 0) {
                        <span class="badge badge--success">Sin cruces</span>
                      } @else {
                        <div class="queue-item-findings">
                          <strong>{{ row.findings.length }} advertencia(s):</strong>
                          <ul>
                            @for (f of row.findings; track $index) {
                              <li>
                                {{ f.conflictingDirectiveName }} · {{ f.conflictingEventTitle }} ({{ f.conflictingTimeRange }})
                              </li>
                            }
                          </ul>
                        </div>
                      }
                    </td>
                    @if (canApprove() && !scheduleClosed() && itemDecision) {
                      <td>
                        <div class="decision-group">
                          <button
                            type="button"
                            class="btn btn--sm"
                            [class.btn--primary]="itemDecision.decision === 'APPROVED'"
                            [class.btn--secondary]="itemDecision.decision !== 'APPROVED'"
                            (click)="setDecision(entry.plan.id, row.item.id, 'APPROVED')"
                          >
                            Aprobar
                          </button>
                          <button
                            type="button"
                            class="btn btn--sm"
                            [class.btn--soft]="itemDecision.decision === 'ADJUSTMENT_REQUESTED'"
                            [class.btn--secondary]="itemDecision.decision !== 'ADJUSTMENT_REQUESTED'"
                            (click)="setDecision(entry.plan.id, row.item.id, 'ADJUSTMENT_REQUESTED')"
                          >
                            Ajuste
                          </button>
                          <button
                            type="button"
                            class="btn btn--sm"
                            [class.btn--danger]="itemDecision.decision === 'REJECTED'"
                            [class.btn--secondary]="itemDecision.decision !== 'REJECTED'"
                            (click)="setDecision(entry.plan.id, row.item.id, 'REJECTED')"
                          >
                            Desaprobar
                          </button>
                        </div>
                      </td>
                      <td>
                        <input
                          class="input"
                          type="text"
                          maxlength="300"
                          [(ngModel)]="itemDecision.comment"
                          placeholder="Observación opcional"
                        />
                      </td>
                    }
                  </tr>
                }
              </tbody>
            </table>
          </div>

          @if (canApprove() && !scheduleClosed()) {
            <div class="form-grid">
              <div class="field">
                <label [for]="'acta-' + entry.plan.id">Referencia de acta de Junta</label>
                <input
                  [id]="'acta-' + entry.plan.id"
                  class="input"
                  type="text"
                  maxlength="120"
                  [(ngModel)]="draft.actaReference"
                  placeholder="Ej. Acta Junta Local N° 03-2026"
                />
              </div>

              <div class="field">
                <label [for]="'summary-' + entry.plan.id">Resumen de revisión</label>
                <input
                  [id]="'summary-' + entry.plan.id"
                  class="input"
                  type="text"
                  maxlength="500"
                  [(ngModel)]="draft.reviewSummary"
                  placeholder="Observaciones generales del acuerdo"
                />
              </div>
            </div>

            <div class="cluster">
              <label class="checkbox" [for]="'sched-now-' + entry.plan.id">
                <input [id]="'sched-now-' + entry.plan.id" type="checkbox" [(ngModel)]="draft.scheduleImmediately" />
                <span>Programar en el cronograma inmediatamente los ítems aprobados</span>
              </label>
            </div>

            @if (draft.scheduleImmediately && (entry.warningItemsCount > 0 || draft.pendingWarnings.length > 0)) {
              <div class="review-ack-box">
                <label class="checkbox" [for]="'ack-plan-' + entry.plan.id">
                  <input [id]="'ack-plan-' + entry.plan.id" type="checkbox" [(ngModel)]="draft.acknowledgeWarnings" />
                  <span>
                    Confirmo programar eventos aprobados con advertencias de simultaneidad en el cronograma
                  </span>
                </label>

                @if (draft.pendingWarnings.length > 0) {
                  <ul>
                    @for (w of draft.pendingWarnings; track $index) {
                      <li class="text-small">{{ w.message }}</li>
                    }
                  </ul>
                }

                <div class="field">
                  <label [for]="'cnote-' + entry.plan.id">Nota operativa de simultaneidad (opcional)</label>
                  <input
                    [id]="'cnote-' + entry.plan.id"
                    class="input"
                    type="text"
                    maxlength="500"
                    [(ngModel)]="draft.conflictNote"
                    placeholder="Acuerdo logístico aprobado en Junta"
                  />
                </div>
              </div>
            }

            <div class="cluster">
              <button
                type="button"
                class="btn btn--primary btn--sm"
                [disabled]="savingPlanId() === entry.plan.id"
                (click)="submitDecisions(entry)"
              >
                {{ savingPlanId() === entry.plan.id ? 'Guardando decisiones…' : 'Registrar decisiones de Junta' }}
              </button>
            </div>
          } @else if (!canApprove()) {
            <p class="text-small text-muted">
              Solo los usuarios con permiso de aprobación de Junta Local pueden emitir dictámenes sobre estos ítems.
            </p>
          }
        </article>
      }

      @if (approvedUnscheduled().length > 0) {
        <article class="card stack">
          <div class="card__header">
            <h2 class="card__title">Ítems aprobados pendientes de programar ({{ approvedUnscheduled().length }})</h2>
          </div>

          <div class="table-wrap">
            <table class="table">
              <thead>
                <tr>
                  <th>Directiva</th>
                  <th>Actividad</th>
                  <th>Fecha / Horario</th>
                  <th>Espacio sugerido</th>
                  @if ((canApprove() || canManage()) && !scheduleClosed()) {
                    <th class="text-right">Acción</th>
                  }
                </tr>
              </thead>
              <tbody>
                @for (item of approvedUnscheduled(); track item.itemId) {
                  @let itemAck = scheduleDraftFor(item.itemId);
                  <tr>
                    <td>{{ item.directiveName }}</td>
                    <td>
                      <strong>{{ item.title }}</strong>
                      @if (itemAck.pendingWarnings.length > 0) {
                        <div class="review-ack-box">
                          <label class="checkbox" [for]="'sched-item-ack-' + item.itemId">
                            <input
                              [id]="'sched-item-ack-' + item.itemId"
                              type="checkbox"
                              [(ngModel)]="itemAck.acknowledgeWarnings"
                            />
                            <span>Confirmo programar con simultaneidad ({{ itemAck.pendingWarnings.length }} advertencia(s))</span>
                          </label>
                          <input
                            class="input"
                            type="text"
                            maxlength="500"
                            [(ngModel)]="itemAck.conflictNote"
                            placeholder="Nota operativa opcional"
                          />
                        </div>
                      }
                    </td>
                    <td>
                      <div>{{ item.startsOn }}</div>
                      <div class="text-small text-muted">{{ formatProposedTime(item) }}</div>
                    </td>
                    <td>{{ item.preferredSpaceName ?? 'Por definir' }}</td>
                    @if ((canApprove() || canManage()) && !scheduleClosed()) {
                      <td class="text-right">
                        <button
                          type="button"
                          class="btn btn--primary btn--sm"
                          [disabled]="schedulingItemId() === item.itemId"
                          (click)="scheduleItem(item)"
                        >
                          {{ schedulingItemId() === item.itemId ? 'Programando…' : 'Programar en calendario' }}
                        </button>
                      </td>
                    }
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </article>
      }
    </div>
  `,
})
export class BoardReviewQueueComponent {
  private readonly repository = inject(PlanningRepository);

  readonly year = input.required<number>();
  readonly canApprove = input(false);
  readonly canManage = input(false);
  readonly scheduleClosed = input(false);
  readonly approvedUnscheduled = input<readonly ProposedCalendarItem[]>([]);
  readonly refreshToken = input(0);

  readonly decided = output<void>();

  protected readonly loading = signal(false);
  protected readonly savingPlanId = signal<number | null>(null);
  protected readonly schedulingItemId = signal<number | null>(null);
  protected readonly queue = signal<readonly ReviewQueuePlan[]>([]);
  protected readonly error = signal<string | null>(null);
  protected readonly feedback = signal<string | null>(null);
  private readonly drafts = new Map<number, PlanReviewDraft>();
  private readonly scheduleItemDrafts = new Map<
    number,
    { acknowledgeWarnings: boolean; conflictNote: string; pendingWarnings: readonly ConflictFinding[] }
  >();

  protected readonly totalWarningsInQueue = computed(() =>
    this.queue().reduce((acc, p) => acc + p.warningItemsCount, 0),
  );

  constructor() {
    effect(() => {
      const yr = this.year();
      this.refreshToken();
      untracked(() => void this.loadQueue(yr));
    });
  }

  protected async reloadQueue(): Promise<void> {
    await this.loadQueue(this.year());
  }

  protected planStatusMeta(status: ReviewQueuePlan['plan']['status']) {
    return WORK_PLAN_STATUS_META[status];
  }

  protected channelLabel(channel: WorkPlanDeliveryChannel): string {
    return DELIVERY_CHANNEL_LABELS[channel];
  }

  protected categoryLabel(category: WorkPlanItem['category']): string {
    return CATEGORY_LABELS[category];
  }

  protected formatItemTime(item: WorkPlanItem): string {
    if (item.isAllDay) return 'Todo el día';
    return `${formatMinuteLabel(item.startMinute ?? 0)} – ${formatMinuteLabel(item.endMinute ?? 1440)}`;
  }

  protected formatProposedTime(item: ProposedCalendarItem): string {
    if (item.isAllDay) return 'Todo el día';
    return `${formatMinuteLabel(item.startMinute ?? 0)} – ${formatMinuteLabel(item.endMinute ?? 1440)}`;
  }

  protected scheduleDraftFor(itemId: number) {
    let draft = this.scheduleItemDrafts.get(itemId);
    if (!draft) {
      draft = { acknowledgeWarnings: false, conflictNote: '', pendingWarnings: [] };
      this.scheduleItemDrafts.set(itemId, draft);
    }
    return draft;
  }

  protected async scheduleItem(item: ProposedCalendarItem): Promise<void> {
    const draft = this.scheduleDraftFor(item.itemId);
    this.schedulingItemId.set(item.itemId);
    this.error.set(null);
    this.feedback.set(null);
    try {
      await firstValueFrom(
        this.repository.scheduleApprovedItem(item.itemId, {
          acknowledgeWarnings: draft.acknowledgeWarnings,
          conflictNote: nullableText(draft.conflictNote),
        }),
      );
      this.scheduleItemDrafts.delete(item.itemId);
      this.feedback.set(`Actividad "${item.title}" programada en el cronograma.`);
      this.decided.emit();
    } catch (err) {
      const warnings = extractConflictWarnings(err);
      if (err instanceof DomainError && err.code === 'WARNING_CONFIRMATION_REQUIRED') {
        draft.pendingWarnings = warnings;
      }
      this.error.set(userMessage(err));
    } finally {
      this.schedulingItemId.set(null);
    }
  }

  protected draftFor(entry: ReviewQueuePlan): PlanReviewDraft {
    let draft = this.drafts.get(entry.plan.id);
    if (!draft) {
      const itemDecisions: Record<number, { decision: ItemDecisionChoice; comment: string }> = {};
      for (const row of entry.items) {
        itemDecisions[row.item.id] = {
          decision: row.item.status === 'REJECTED' ? 'REJECTED' : row.item.status === 'ADJUSTMENT_REQUESTED' ? 'ADJUSTMENT_REQUESTED' : 'APPROVED',
          comment: row.item.decisionComment ?? '',
        };
      }
      draft = {
        actaReference: entry.plan.reviewActaRef ?? '',
        reviewSummary: entry.plan.reviewSummary ?? '',
        scheduleImmediately: true,
        acknowledgeWarnings: false,
        conflictNote: '',
        itemDecisions,
        pendingWarnings: [],
      };
      this.drafts.set(entry.plan.id, draft);
    }
    return draft;
  }

  protected setDecision(planId: number, itemId: number, decision: ItemDecisionChoice): void {
    const draft = this.drafts.get(planId);
    if (draft?.itemDecisions[itemId]) {
      draft.itemDecisions[itemId].decision = decision;
    }
  }

  protected markAllApproved(entry: ReviewQueuePlan): void {
    const draft = this.draftFor(entry);
    for (const row of entry.items) {
      draft.itemDecisions[row.item.id].decision = 'APPROVED';
    }
  }

  protected async submitDecisions(entry: ReviewQueuePlan): Promise<void> {
    const draft = this.draftFor(entry);
    const decisions = entry.items.map((row) => {
      const choice = draft.itemDecisions[row.item.id];
      return {
        workPlanItemId: row.item.id,
        decision: choice?.decision ?? ('APPROVED' as ItemDecisionChoice),
        comment: nullableText(choice?.comment),
      };
    });

    this.savingPlanId.set(entry.plan.id);
    this.error.set(null);
    this.feedback.set(null);
    try {
      const res = await firstValueFrom(
        this.repository.recordDecisions(entry.plan.id, {
          actaReference: nullableText(draft.actaReference),
          reviewSummary: nullableText(draft.reviewSummary),
          scheduleImmediately: draft.scheduleImmediately,
          acknowledgeWarnings: draft.acknowledgeWarnings,
          conflictNote: nullableText(draft.conflictNote),
          decisions,
        }),
      );
      this.drafts.delete(entry.plan.id);
      this.feedback.set(
        `Decisiones registradas para ${entry.plan.directiveName}: ${res.decidedCount} ítem(s) evaluados, ${res.scheduledCount} evento(s) programado(s).`,
      );
      await this.loadQueue(this.year());
      this.decided.emit();
    } catch (err) {
      const warnings = extractConflictWarnings(err);
      if (err instanceof DomainError && err.code === 'WARNING_CONFIRMATION_REQUIRED') {
        draft.pendingWarnings = warnings;
      }
      this.error.set(userMessage(err));
    } finally {
      this.savingPlanId.set(null);
    }
  }

  private async loadQueue(year: number): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const rows = await firstValueFrom(this.repository.getReviewQueue(year));
      this.drafts.clear();
      this.queue.set(rows);
    } catch (err) {
      this.error.set(userMessage(err));
    } finally {
      this.loading.set(false);
    }
  }
}
