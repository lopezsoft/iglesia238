import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MoneyPipe } from '../../../../shared/pipes/money.pipe';
import { CustomTooltipDirective } from '../../../../shared/ui/custom-tooltip.directive';
import { IconComponent } from '../../../../shared/ui/icon.component';
import { StatusBadgeComponent } from '../../../../shared/ui/status-badge.component';
import { FundRow, SetupOverview } from '../data/accounting-setup.models';

/** Funds tab: fund table with opening balance, lock status and actions. */
@Component({
  selector: 'app-funds-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CustomTooltipDirective, IconComponent, MoneyPipe, RouterLink, StatusBadgeComponent],
  template: `
    <div class="stack">
      <section class="card card--flush" aria-labelledby="funds-title">
        <div class="card__header panel-header">
          <div>
            <h2 id="funds-title">Fondos</h2>
            <p class="text-muted text-small">
              El saldo inicial es el valor con que cada fondo abre el año contable {{ overview()?.year }}.
              @if (overview() && !overview()!.congregationScoped) {
                Vista consolidada de todas las sedes: selecciona una sede para editar saldos.
              }
            </p>
          </div>
        </div>
        <div class="table-wrap">
          <table class="table">
            <thead>
              <tr>
                <th scope="col">Nombre</th>
                <th scope="col" class="text-right">Saldo inicial {{ overview()?.year }}</th>
                <th scope="col">Estado</th>
                <th scope="col"><span class="visually-hidden">Acciones</span></th>
              </tr>
            </thead>
            <tbody>
              @for (fund of funds(); track fund.id) {
                <tr>
                  <td>
                    <div class="fund-name-cell">
                      <strong>{{ fund.name }}</strong>
                      <div class="cluster fund-badges">
                        <span
                          tabindex="0"
                          [appCustomTooltip]="
                            fund.congregationId
                              ? 'Fondo exclusivo de la sede activa.'
                              : 'Fondo compartido a nivel de toda la denominación.'
                          "
                        >
                          <app-status-badge
                            [label]="fund.congregationId ? 'Sede local' : 'Denominación'"
                            [tone]="fund.congregationId ? 'cyan' : 'neutral'"
                          />
                        </span>
                        @if (fund.directiveName) {
                          <span
                            tabindex="0"
                            [appCustomTooltip]="'Fondo vinculado a la directiva o comité: ' + fund.directiveName"
                          >
                            <app-status-badge
                              [label]="'Directiva: ' + fund.directiveName"
                              tone="indigo"
                            />
                          </span>
                        }
                      </div>
                    </div>
                  </td>
                  <td class="num">
                    <div class="balance-cell">
                      <span>{{ fund.openingBalance | money }}</span>
                      @if (isBalanceLocked(fund)) {
                        <span
                          class="lock-chip lock-chip--locked"
                          tabindex="0"
                          [appCustomTooltip]="lockTooltip(fund)"
                        >
                          <app-icon name="lock" [size]="14" />
                          <span>Bloqueado</span>
                        </span>
                      } @else {
                        <span
                          class="lock-chip lock-chip--editable"
                          tabindex="0"
                          appCustomTooltip="Saldo inicial editable mientras no existan movimientos ni periodos cerrados en el año."
                        >
                          <app-icon name="edit" [size]="14" />
                          <span>Editable</span>
                        </span>
                      }
                    </div>
                  </td>
                  <td>
                    <app-status-badge
                      [label]="fund.isActive ? 'Activo' : 'Inactivo'"
                      [tone]="fund.isActive ? 'success' : 'neutral'"
                    />
                  </td>
                  <td>
                    <div class="cluster row-actions">
                      <a class="btn btn--ghost btn--sm" routerLink="/accounting/cash-book">Libro de caja</a>
                      @if (canManage()) {
                        <button type="button" class="btn btn--secondary btn--sm" [attr.aria-label]="'Editar ' + fund.name" (click)="edit.emit(fund)">
                          Editar
                        </button>
                        @if (!fund.inUse) {
                          <button type="button" class="btn btn--danger-ghost btn--sm" [attr.aria-label]="'Eliminar ' + fund.name" (click)="remove.emit(fund)">
                            Eliminar
                          </button>
                        }
                      }
                    </div>
                  </td>
                </tr>
              }
            </tbody>
            <tfoot>
              <tr>
                <td>Total saldos iniciales {{ overview()?.year }}</td>
                <td class="num">{{ openingTotal() | money }}</td>
                <td colspan="2"></td>
              </tr>
            </tfoot>
          </table>
        </div>
        <p class="text-muted text-small table-note">{{ funds().length }} fondos · los fondos con movimientos no se eliminan: se desactivan.</p>
      </section>
    </div>
  `,
  styles: `
    @use 'tokens' as *;
    .panel-header {
      padding: $space-5 $space-5 0;
    }
    .fund-name-cell {
      display: flex;
      flex-direction: column;
      gap: $space-1;
    }
    .fund-badges {
      gap: $space-2;
    }
    .balance-cell {
      display: inline-flex;
      align-items: center;
      justify-content: flex-end;
      gap: $space-2;
    }
    .lock-chip {
      display: inline-flex;
      align-items: center;
      gap: $space-1;
      padding: 0.125rem $space-2;
      border-radius: $radius-pill;
      font-size: $font-size-xs;
      font-weight: $font-weight-medium;
      line-height: 1.4;
      cursor: help;
    }
    .lock-chip--locked {
      background: $color-warning-soft;
      color: $color-warning;
    }
    .lock-chip--editable {
      background: $color-surface-2;
      border: 1px solid $color-border;
      color: $color-ink-muted;
    }
    .row-actions {
      justify-content: flex-end;
      flex-wrap: nowrap;
    }
    .table-note {
      padding: $space-3 $space-5;
    }
  `,
})
export class FundsPanelComponent {
  readonly funds = input.required<readonly FundRow[]>();
  readonly overview = input<SetupOverview | undefined>();
  readonly canManage = input(false);
  readonly edit = output<FundRow>();
  readonly remove = output<FundRow>();

  protected readonly openingTotal = computed(() =>
    this.funds().reduce((sum, fund) => sum + fund.openingBalance, 0),
  );

  protected isBalanceLocked(fund: FundRow): boolean {
    return fund.openingLocked || !(this.overview()?.congregationScoped ?? true);
  }

  protected lockTooltip(fund: FundRow): string {
    if (!(this.overview()?.congregationScoped ?? true)) {
      return 'Vista consolidada de todas las sedes: selecciona una sede para editar el saldo inicial.';
    }
    return fund.openingLocked
      ? 'Bloqueado por movimientos o periodos cerrados en el año: los ajustes se registran con un comprobante.'
      : 'Saldo inicial editable.';
  }
}
