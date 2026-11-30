import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { MoneyPipe } from '../../../../shared/pipes/money.pipe';
import { CustomTooltipDirective } from '../../../../shared/ui/custom-tooltip.directive';
import { EmptyStateComponent } from '../../../../shared/ui/feedback.components';
import { IconComponent } from '../../../../shared/ui/icon.component';
import { StatusBadgeComponent } from '../../../../shared/ui/status-badge.component';
import {
  SetupOverview,
  TREASURY_ACCOUNT_KIND_LABELS,
  TreasuryAccountKind,
  TreasuryAccountRow,
} from '../data/accounting-setup.models';

/** Custody accounts tab: physical cash boxes, petty cash, bank accounts and digital wallets. */
@Component({
  selector: 'app-treasury-accounts-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CustomTooltipDirective, EmptyStateComponent, IconComponent, MoneyPipe, StatusBadgeComponent],
  styles: `
    @use 'tokens' as *;

    .panel-header {
      padding: $space-5 $space-5 0;
    }

    .row-actions {
      justify-content: flex-end;
      flex-wrap: nowrap;
    }

    .table-note {
      padding: $space-3 $space-5;
    }
  `,
  template: `
    <section class="card card--flush" aria-labelledby="treasury-title">
      <div class="card__header panel-header">
        <div>
          <h2 id="treasury-title">Cajas, cuentas bancarias y billeteras</h2>
          <p class="text-muted text-small">
            Lugares físicos o digitales donde reposa el dinero de {{ overview()?.scopeLabel ?? 'la sede' }}.
            Su suma inicial debe cuadrar con la suma de fondos y directivas.
          </p>
        </div>
        @if (canManage() && congregationScoped()) {
          <button type="button" class="btn btn--primary btn--sm" (click)="create.emit()">
            <app-icon name="plus" [size]="14" />
            Nueva caja / banco
          </button>
        }
      </div>

      @if (!congregationScoped()) {
        <div class="table-note">
          <div class="alert alert--warning" role="status">
            <app-icon name="alert" />
            <span>Selecciona una sede específica para administrar sus cajas físicas y cuentas bancarias.</span>
          </div>
        </div>
      } @else if (accounts().length === 0) {
        <app-empty-state
          icon="banknote"
          title="Sin cajas ni cuentas registradas"
          description="Crea tu Caja General, Caja Menor, cuenta bancaria o billetera Nequi/Daviplata para distribuir el saldo inicial."
        >
          @if (canManage()) {
            <button type="button" class="btn btn--primary" (click)="create.emit()">
              <app-icon name="plus" [size]="16" />
              Registrar primera caja o cuenta
            </button>
          }
        </app-empty-state>
      } @else {
        <div class="table-wrap">
          <table class="table">
            <thead>
              <tr>
                <th scope="col">Nombre</th>
                <th scope="col">Tipo</th>
                <th scope="col">Entidad / Custodio</th>
                <th scope="col" class="text-right">Saldo inicial {{ overview()?.year }}</th>
                <th scope="col">Estado</th>
                <th scope="col"><span class="visually-hidden">Acciones</span></th>
              </tr>
            </thead>
            <tbody>
              @for (item of accounts(); track item.id) {
                <tr>
                  <td>
                    <div><strong>{{ item.name }}</strong></div>
                    @if (item.directiveName) {
                      <div class="text-muted text-small">Directiva: {{ item.directiveName }}</div>
                    }
                  </td>
                  <td>
                    <app-status-badge [label]="kindLabel(item.kind)" [tone]="kindTone(item.kind)" />
                  </td>
                  <td>
                    <div>{{ item.institutionName ?? 'Custodia en sede' }} @if (item.accountMask) { · {{ item.accountMask }} }</div>
                    @if (item.responsibleName) {
                      <div class="text-muted text-small">Custodio: {{ item.responsibleName }}</div>
                    }
                  </td>
                  <td class="num">{{ item.openingBalance | money }}</td>
                  <td>
                    <app-status-badge
                      [label]="item.isActive ? 'Activa' : 'Inactiva'"
                      [tone]="item.isActive ? 'success' : 'neutral'"
                    />
                  </td>
                  <td>
                    @if (canManage()) {
                      <div class="cluster row-actions">
                        <button type="button" class="btn btn--secondary btn--sm" (click)="edit.emit(item)">Editar</button>
                        @if (!item.inUse) {
                          <button type="button" class="btn btn--danger-ghost btn--sm" (click)="remove.emit(item)">Eliminar</button>
                        } @else {
                          <span
                            class="text-muted text-small"
                            tabindex="0"
                            appCustomTooltip="Tiene saldo inicial o traslados asociados; desactívala en lugar de eliminarla."
                          >
                            En uso
                          </span>
                        }
                      </div>
                    }
                  </td>
                </tr>
              }
            </tbody>
            <tfoot>
              <tr>
                <td colspan="3">Total en cajas y bancos ({{ accounts().length }})</td>
                <td class="num">{{ totalOpening() | money }}</td>
                <td colspan="2"></td>
              </tr>
            </tfoot>
          </table>
        </div>
      }
    </section>
  `,
})
export class TreasuryAccountsPanelComponent {
  readonly accounts = input.required<readonly TreasuryAccountRow[]>();
  readonly overview = input<SetupOverview | undefined>();
  readonly canManage = input(false);
  readonly create = output<void>();
  readonly edit = output<TreasuryAccountRow>();
  readonly remove = output<TreasuryAccountRow>();

  protected readonly congregationScoped = computed(() => this.overview()?.congregationScoped ?? true);
  protected readonly totalOpening = computed(() =>
    this.accounts().reduce((sum, item) => sum + item.openingBalance, 0),
  );

  protected kindLabel(kind: TreasuryAccountKind): string {
    return TREASURY_ACCOUNT_KIND_LABELS[kind];
  }

  protected kindTone(kind: TreasuryAccountKind): 'success' | 'cyan' | 'indigo' | 'info' {
    switch (kind) {
      case 'CASH_BOX':
        return 'success';
      case 'PETTY_CASH':
        return 'cyan';
      case 'BANK_ACCOUNT':
        return 'indigo';
      case 'DIGITAL_WALLET':
        return 'info';
    }
  }
}
