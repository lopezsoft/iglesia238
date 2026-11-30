import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { userMessage } from '../../../../core/errors/domain-error';
import { MoneyPipe } from '../../../../shared/pipes/money.pipe';
import { CustomTooltipDirective } from '../../../../shared/ui/custom-tooltip.directive';
import { EmptyStateComponent } from '../../../../shared/ui/feedback.components';
import { IconComponent } from '../../../../shared/ui/icon.component';
import { SearchableSelectComponent, SearchableSelectOption } from '../../../../shared/ui/searchable-select.component';
import { StatusBadgeComponent } from '../../../../shared/ui/status-badge.component';
import {
  OPENING_BALANCE_SOURCE_LABELS,
  OpeningBalanceSource,
  OpeningBalancesMatrix,
  TREASURY_ACCOUNT_KIND_LABELS,
  TreasuryAccountKind,
  TreasuryHandoverRow,
} from '../data/accounting-setup.models';
import { AccountingSetupRepository } from '../data/accounting-setup.repository';

const SOURCES: readonly OpeningBalanceSource[] = [
  'INITIAL_ONBOARDING',
  'YEAR_END_CARRYOVER',
  'DIRECTIVE_HANDOVER',
  'MANUAL_ADJUSTMENT',
];

function roundCents(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
}

/** Side-by-side matrix reconciling initial balances of custody accounts vs local funds & directives, plus treasury handovers. */
@Component({
  selector: 'app-opening-balances-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CustomTooltipDirective,
    DatePipe,
    EmptyStateComponent,
    FormsModule,
    IconComponent,
    MoneyPipe,
    SearchableSelectComponent,
    StatusBadgeComponent,
  ],
  styles: `
    @use 'tokens' as *;

    .panel-header {
      padding: $space-5 $space-5 0;
    }

    .matrix-toolbar {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr));
      gap: $space-3;
      padding: $space-4 $space-5 0;
    }

    .reconcile-banner {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: $space-4;
      margin: 0 $space-5;
      padding: $space-3 $space-4;
      border: 1px solid $color-border;
      border-radius: $radius-control;
      background: $color-surface-2;
    }

    .reconcile-metrics {
      display: flex;
      flex-wrap: wrap;
      gap: $space-5;
    }

    .metric {
      display: flex;
      flex-direction: column;
      gap: $space-1;

      &__label {
        font-size: $font-size-xs;
        color: $color-ink-muted;
      }

      &__value {
        font-size: $font-size-md;
        font-weight: $font-weight-bold;
        font-variant-numeric: tabular-nums;
      }
    }

    .matrix-columns {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(19rem, 1fr));
      gap: $space-4;
      padding: 0 $space-5;
    }

    .matrix-card {
      display: flex;
      flex-direction: column;
      gap: $space-3;
      padding: $space-4;
      background: $color-surface-2;
      border: 1px solid $color-border;
      border-radius: $radius-control;

      &__head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: $space-2;
      }
    }

    .amount-input {
      max-width: 10.5rem;
      text-align: right;
      font-variant-numeric: tabular-nums;
    }

    .fund-input-wrap {
      justify-content: flex-end;
      flex-wrap: nowrap;
    }

    .matrix-footer {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: $space-3;
      padding: 0 $space-5 $space-5;
    }

    .handovers-section {
      display: flex;
      flex-direction: column;
      gap: $space-3;
      padding: $space-4 $space-5 $space-5;
      border-top: 1px solid $color-border;
    }

    .handover-card {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: $space-3;
      padding: $space-3;
      background: $color-surface-2;
      border: 1px solid $color-border;
      border-radius: $radius-control;
    }
  `,
  template: `
    <div class="stack">
      <section class="card card--flush stack" aria-labelledby="opening-matrix-title">
        <div class="card__header panel-header">
          <div>
            <h2 id="opening-matrix-title">Saldos iniciales y cuadre general / por directiva</h2>
            <p class="text-muted text-small">
              Registra cuánto dinero recibes al iniciar {{ year() }} en cajas y bancos vs cómo se distribuye entre Fondo Local y cada directiva o comité.
            </p>
          </div>
          @if (canManage() && matrix()?.congregationScoped) {
            <button type="button" class="btn btn--secondary btn--sm" (click)="openHandoverDialog.emit()">
              <app-icon name="file-text" [size]="14" />
              Registrar acta de empalme
            </button>
          }
        </div>

        @if (matrix(); as m) {
          @if (!m.congregationScoped) {
            <div class="matrix-footer">
              <div class="alert alert--warning" role="status">
                <app-icon name="alert" />
                <span>Estás en vista de toda la denominación. Selecciona una sede para editar saldos iniciales y registrar actas de empalme.</span>
              </div>
            </div>
          } @else {
            <div class="matrix-toolbar">
              <div class="field">
                <label for="ob-year">Año de apertura</label>
                <app-searchable-select
                  selectId="ob-year"
                  [options]="yearSelectOptions"
                  [ngModel]="year()"
                  (ngModelChange)="onYearSelected($event)"
                />
              </div>
              <div class="field">
                <label for="ob-effective">Fecha de corte</label>
                <input id="ob-effective" class="input" type="date" [(ngModel)]="effectiveOn" [disabled]="!canManage()" />
              </div>
              <div class="field">
                <label for="ob-source">Origen del registro</label>
                <app-searchable-select
                  selectId="ob-source"
                  [options]="sources"
                  [(ngModel)]="source"
                  [disabled]="!canManage()"
                />
              </div>
              <div class="field">
                <label for="ob-acta">Acta o soporte</label>
                <input
                  id="ob-acta"
                  class="input"
                  type="text"
                  maxlength="120"
                  [(ngModel)]="actaReference"
                  [disabled]="!canManage()"
                  placeholder="Ej. Acta Empalme 01-2026"
                />
              </div>
            </div>

            <div class="reconcile-banner" role="status" aria-live="polite">
              <div class="reconcile-metrics">
                <div class="metric">
                  <span class="metric__label">Total en Cajas y Bancos</span>
                  <span class="metric__value">{{ totalAccounts() | money }}</span>
                </div>
                <div class="metric">
                  <span class="metric__label">Total asignado a Fondos y Directivas</span>
                  <span class="metric__value">{{ totalFunds() | money }}</span>
                </div>
                <div class="metric">
                  <span class="metric__label">Diferencia (Custodia − Fondos)</span>
                  <span class="metric__value">{{ difference() | money }}</span>
                </div>
              </div>
              <app-status-badge
                [label]="isBalanced() ? 'Cuadre exacto' : 'Diferencia pendiente por cuadrar'"
                [tone]="isBalanced() ? 'success' : 'warning'"
              />
            </div>

            <div class="matrix-columns">
              <div class="matrix-card">
                <div class="matrix-card__head">
                  <h3>1. Cajas, bancos y billeteras</h3>
                  <button type="button" class="btn btn--ghost btn--sm" (click)="goToTab.emit('treasury')">
                    Administrar
                  </button>
                </div>
                @if (m.treasuryAccounts.length === 0) {
                  <app-empty-state
                    icon="banknote"
                    title="Falta crear cajas o cuentas bancarias"
                    description="Registra al menos una caja o banco para indicar dónde está custodiado el saldo inicial."
                  >
                    <button type="button" class="btn btn--secondary btn--sm" (click)="goToTab.emit('treasury')">
                      Ir a Cajas y bancos
                    </button>
                  </app-empty-state>
                } @else {
                  <div class="table-wrap">
                    <table class="table">
                      <thead>
                        <tr>
                          <th scope="col">Custodia</th>
                          <th scope="col" class="text-right">Saldo inicial</th>
                        </tr>
                      </thead>
                      <tbody>
                        @for (acc of m.treasuryAccounts; track acc.treasuryAccountId) {
                          <tr>
                            <td>
                              <div><strong>{{ acc.name }}</strong></div>
                              <div class="text-muted text-small">
                                {{ kindLabel(acc.kind) }}
                                @if (acc.directiveName) {
                                  · {{ acc.directiveName }}
                                }
                              </div>
                            </td>
                            <td class="num">
                              <input
                                type="number"
                                class="input amount-input"
                                inputmode="decimal"
                                min="0"
                                step="0.01"
                                [attr.aria-label]="'Saldo inicial de ' + acc.name"
                                [disabled]="!canManage()"
                                [ngModel]="accountAmount(acc.treasuryAccountId)"
                                (ngModelChange)="setAccountAmount(acc.treasuryAccountId, $event)"
                              />
                            </td>
                          </tr>
                        }
                      </tbody>
                    </table>
                  </div>
                }
              </div>

              <div class="matrix-card">
                <div class="matrix-card__head">
                  <h3>2. Fondos locales y directivas</h3>
                  <button type="button" class="btn btn--ghost btn--sm" (click)="goToTab.emit('funds')">
                    Ver fondos
                  </button>
                </div>
                <div class="table-wrap">
                  <table class="table">
                    <thead>
                      <tr>
                        <th scope="col">Fondo / Directiva</th>
                        <th scope="col" class="text-right">Saldo asignado</th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (fund of m.funds; track fund.fundId) {
                        <tr>
                          <td>
                            <div><strong>{{ fund.fundName }}</strong></div>
                            <div class="text-muted text-small">
                              {{ fund.congregationId ? 'Sede local' : 'Denominación' }}
                              @if (fund.directiveName) {
                                · Directiva: {{ fund.directiveName }}
                              }
                            </div>
                          </td>
                          <td class="num">
                            <div class="cluster fund-input-wrap">
                              @if (fund.openingLocked) {
                                <span
                                  class="text-muted text-small"
                                  tabindex="0"
                                  appCustomTooltip="Bloqueado porque ya tiene movimientos o periodos cerrados en el año."
                                >
                                  <app-icon name="lock" [size]="14" />
                                </span>
                              }
                              <input
                                type="number"
                                class="input amount-input"
                                inputmode="decimal"
                                min="0"
                                step="0.01"
                                [attr.aria-label]="'Saldo inicial de ' + fund.fundName"
                                [disabled]="!canManage() || fund.openingLocked"
                                [ngModel]="fundAmount(fund.fundId)"
                                (ngModelChange)="setFundAmount(fund.fundId, $event)"
                              />
                            </div>
                          </td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            @if (error()) {
              <div class="matrix-footer">
                <div class="alert alert--danger" role="alert">{{ error() }}</div>
              </div>
            }

            @if (canManage()) {
              <div class="matrix-footer">
                <div class="stack">
                  <label class="checkbox" for="ob-require-balanced">
                    <input id="ob-require-balanced" type="checkbox" [(ngModel)]="requireBalanced" />
                    <span>Exigir cuadre exacto entre Cajas/Bancos y Fondos antes de guardar</span>
                  </label>
                  <div class="field">
                    <label for="ob-notes">Notas de apertura</label>
                    <input
                      id="ob-notes"
                      class="input"
                      type="text"
                      maxlength="255"
                      [(ngModel)]="notes"
                      placeholder="Observación de cierre o entrega inicial"
                    />
                  </div>
                </div>
                <button type="button" class="btn btn--primary" [disabled]="saving()" (click)="save()">
                  {{ saving() ? 'Guardando matriz…' : 'Guardar saldos iniciales' }}
                </button>
              </div>
            }

            <div class="handovers-section">
              <div class="card__header">
                <div>
                  <h3>Actas digitales de entrega / empalme ({{ year() }})</h3>
                  <p class="text-muted text-small">Constancia de entrega entre tesorero saliente, tesorero entrante, pastor y fiscal.</p>
                </div>
                @if (canManage()) {
                  <button type="button" class="btn btn--secondary btn--sm" (click)="openHandoverDialog.emit()">
                    <app-icon name="plus" [size]="14" />
                    Nueva acta de empalme
                  </button>
                }
              </div>

              @if (handovers().length === 0) {
                <p class="text-muted text-small">Aún no hay actas registradas para {{ year() }}. Una vez cuadres los saldos, registra el acta formal de entrega.</p>
              } @else {
                @for (item of handovers(); track item.id) {
                  <div class="handover-card">
                    <div class="stack">
                      <div class="cluster">
                        <strong>{{ item.actaReference || ('Acta ' + item.effectiveOn) }}</strong>
                        <app-status-badge
                          [label]="item.status === 'SIGNED' ? 'Firmada' : 'Borrador'"
                          [tone]="item.status === 'SIGNED' ? 'success' : 'warning'"
                        />
                        @if (item.signedAt) {
                          <span class="text-muted text-small">Firmada el {{ item.signedAt | date: 'mediumDate' }}</span>
                        }
                      </div>
                      <div class="text-muted text-small">
                        Saliente: <strong>{{ item.outgoingTreasurerName }}</strong> → Entrante: <strong>{{ item.incomingTreasurerName }}</strong>
                        @if (item.pastorName) { · Pastor: {{ item.pastorName }} }
                        @if (item.fiscalName) { · Fiscal: {{ item.fiscalName }} }
                      </div>
                      <div class="text-muted text-small">
                        Fondos: <strong>{{ item.totalFundsOpening | money }}</strong> · Cajas/Bancos: <strong>{{ item.totalAccountsOpening | money }}</strong>
                      </div>
                    </div>
                    @if (item.status === 'DRAFT' && canManage()) {
                      <button
                        type="button"
                        class="btn btn--primary btn--sm"
                        [disabled]="signingHandoverId() === item.id"
                        (click)="signHandover.emit(item)"
                      >
                        <app-icon name="check" [size]="14" />
                        {{ signingHandoverId() === item.id ? 'Firmando…' : 'Firmar acta' }}
                      </button>
                    }
                  </div>
                }
              }
            </div>
          }
        }
      </section>
    </div>
  `,
})
export class OpeningBalancesPanelComponent {
  private readonly repository = inject(AccountingSetupRepository);

  readonly matrix = input<OpeningBalancesMatrix | null | undefined>(null);
  readonly handovers = input<readonly TreasuryHandoverRow[]>([]);
  readonly year = input.required<number>();
  readonly canManage = input(false);
  readonly signingHandoverId = input<number | null>(null);

  readonly yearChange = output<number>();
  readonly saved = output<OpeningBalancesMatrix>();
  readonly openHandoverDialog = output<void>();
  readonly signHandover = output<TreasuryHandoverRow>();
  readonly goToTab = output<string>();

  protected readonly sources: readonly SearchableSelectOption<OpeningBalanceSource>[] = SOURCES.map((value) => ({
    value,
    label: OPENING_BALANCE_SOURCE_LABELS[value],
  }));
  protected readonly yearSelectOptions: readonly SearchableSelectOption<number>[] = [
    new Date().getFullYear() - 1,
    new Date().getFullYear(),
    new Date().getFullYear() + 1,
  ].map((y) => ({ value: y, label: String(y) }));

  protected readonly effectiveOn = signal('');
  protected readonly actaReference = signal('');
  protected readonly source = signal<OpeningBalanceSource>('INITIAL_ONBOARDING');
  protected readonly notes = signal('');
  protected readonly requireBalanced = signal(true);
  protected readonly fundAmounts = signal<Record<number, number>>({});
  protected readonly accountAmounts = signal<Record<number, number>>({});
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly totalFunds = computed(() => {
    const m = this.matrix();
    if (!m) {
      return 0;
    }
    const map = this.fundAmounts();
    return roundCents(m.funds.reduce((sum, f) => sum + Number(map[f.fundId] ?? f.amount ?? 0), 0));
  });

  protected readonly totalAccounts = computed(() => {
    const m = this.matrix();
    if (!m) {
      return 0;
    }
    const map = this.accountAmounts();
    return roundCents(
      m.treasuryAccounts.reduce((sum, a) => sum + Number(map[a.treasuryAccountId] ?? a.amount ?? 0), 0),
    );
  });

  protected readonly difference = computed(() => roundCents(this.totalAccounts() - this.totalFunds()));
  protected readonly isBalanced = computed(() => Math.abs(this.difference()) <= 0.01);

  constructor() {
    effect(() => {
      const m = this.matrix();
      if (!m) {
        return;
      }
      const nextFunds: Record<number, number> = {};
      for (const f of m.funds) {
        nextFunds[f.fundId] = f.amount;
      }
      const nextAccounts: Record<number, number> = {};
      for (const a of m.treasuryAccounts) {
        nextAccounts[a.treasuryAccountId] = a.amount;
      }
      this.fundAmounts.set(nextFunds);
      this.accountAmounts.set(nextAccounts);
      this.effectiveOn.set(m.effectiveOn ?? `${m.year}-01-01`);
      this.actaReference.set(m.actaReference ?? '');
      this.source.set(m.funds[0]?.source ?? 'INITIAL_ONBOARDING');
      this.notes.set(m.funds[0]?.notes ?? '');
      this.error.set(null);
    });
  }

  protected kindLabel(kind: TreasuryAccountKind): string {
    return TREASURY_ACCOUNT_KIND_LABELS[kind];
  }

  protected fundAmount(fundId: number): number {
    return this.fundAmounts()[fundId] ?? 0;
  }

  protected setFundAmount(fundId: number, raw: number | string): void {
    const num = Math.max(0, Number(raw) || 0);
    this.fundAmounts.update((prev) => ({ ...prev, [fundId]: num }));
  }

  protected accountAmount(accountId: number): number {
    return this.accountAmounts()[accountId] ?? 0;
  }

  protected setAccountAmount(accountId: number, raw: number | string): void {
    const num = Math.max(0, Number(raw) || 0);
    this.accountAmounts.update((prev) => ({ ...prev, [accountId]: num }));
  }

  protected onYearSelected(nextYear: number | string): void {
    this.yearChange.emit(Number(nextYear));
  }

  protected async save(): Promise<void> {
    const m = this.matrix();
    if (!m) {
      return;
    }
    if (this.requireBalanced() && !this.isBalanced()) {
      this.error.set(
        `Los saldos deben cuadrar antes de guardar. Diferencia actual: ${this.difference().toFixed(2)}.`,
      );
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    try {
      const result = await firstValueFrom(
        this.repository.saveOpeningMatrix({
          year: m.year,
          effectiveOn: this.effectiveOn().trim() || null,
          actaReference: this.actaReference().trim() || null,
          notes: this.notes().trim() || null,
          source: this.source(),
          requireBalanced: this.requireBalanced(),
          funds: m.funds.map((f) => ({
            fundId: f.fundId,
            amount: f.openingLocked ? f.amount : Number(this.fundAmounts()[f.fundId] ?? 0),
          })),
          treasuryAccounts: m.treasuryAccounts.map((a) => ({
            treasuryAccountId: a.treasuryAccountId,
            amount: Number(this.accountAmounts()[a.treasuryAccountId] ?? 0),
          })),
        }),
      );
      this.saved.emit(result);
    } catch (err) {
      this.error.set(userMessage(err));
    } finally {
      this.saving.set(false);
    }
  }
}
