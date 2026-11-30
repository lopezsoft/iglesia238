import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { userMessage } from '../../../../core/errors/domain-error';
import { MoneyPipe } from '../../../../shared/pipes/money.pipe';
import { CustomTooltipDirective } from '../../../../shared/ui/custom-tooltip.directive';
import { DialogComponent } from '../../../../shared/ui/dialog.component';
import { EmptyStateComponent } from '../../../../shared/ui/feedback.components';
import { IconComponent } from '../../../../shared/ui/icon.component';
import { StatusBadgeComponent } from '../../../../shared/ui/status-badge.component';
import { InternalTransferRow, SetupOverview } from '../data/accounting-setup.models';
import { AccountingSetupRepository } from '../data/accounting-setup.repository';

/** Internal transfers tab (TR vouchers): consignments between cash/bank accounts and fund transfers. */
@Component({
  selector: 'app-internal-transfers-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CustomTooltipDirective,
    DialogComponent,
    EmptyStateComponent,
    IconComponent,
    MoneyPipe,
    ReactiveFormsModule,
    StatusBadgeComponent,
  ],
  styles: `
    @use 'tokens' as *;

    .panel-header {
      padding: $space-5 $space-5 0;
    }

    .table-note {
      padding: $space-3 $space-5;
    }
  `,
  template: `
    <section class="card card--flush" aria-labelledby="transfers-title">
      <div class="card__header panel-header">
        <div>
          <h2 id="transfers-title">Transferencias internas (TR) {{ year() }}</h2>
          <p class="text-muted text-small">
            Consignaciones entre cajas y bancos o traslados entre fondos sin alterar el total de ingresos o egresos de la iglesia.
          </p>
        </div>
        @if (canWrite() && congregationScoped()) {
          <button type="button" class="btn btn--primary btn--sm" (click)="create.emit()">
            <app-icon name="transfer" [size]="14" />
            Nueva transferencia TR
          </button>
        }
      </div>

      @if (!congregationScoped()) {
        <div class="table-note">
          <div class="alert alert--warning" role="status">
            <app-icon name="alert" />
            <span>Selecciona una sede específica para consultar o registrar transferencias internas.</span>
          </div>
        </div>
      } @else if (transfers().length === 0) {
        <app-empty-state
          icon="transfer"
          title="Sin transferencias internas en este año"
          description="Usa una transferencia TR cuando consignes efectivo de Caja General al banco o traslades recursos entre fondos."
        >
          @if (canWrite()) {
            <button type="button" class="btn btn--primary" (click)="create.emit()">
              <app-icon name="plus" [size]="16" />
              Registrar transferencia
            </button>
          }
        </app-empty-state>
      } @else {
        <div class="table-wrap">
          <table class="table">
            <thead>
              <tr>
                <th scope="col">Comprobante</th>
                <th scope="col">Fecha</th>
                <th scope="col">Movimiento</th>
                <th scope="col" class="text-right">Monto</th>
                <th scope="col">Estado</th>
                @if (canWrite()) {
                  <th scope="col"><span class="visually-hidden">Acciones</span></th>
                }
              </tr>
            </thead>
            <tbody>
              @for (row of transfers(); track row.id) {
                <tr>
                  <td>
                    <div><strong>{{ row.voucherCode }}</strong></div>
                    <div class="text-muted text-small">{{ row.description }}</div>
                  </td>
                  <td>{{ row.postedOn }}</td>
                  <td>
                    @if (row.fromTreasuryAccountName && row.toTreasuryAccountName) {
                      <div>Custodia: {{ row.fromTreasuryAccountName }} → {{ row.toTreasuryAccountName }}</div>
                    }
                    @if (row.fromFundName && row.toFundName) {
                      <div>Fondos: {{ row.fromFundName }} → {{ row.toFundName }}</div>
                    }
                  </td>
                  <td class="num">{{ row.amount | money }}</td>
                  <td>
                    <span
                      tabindex="0"
                      [appCustomTooltip]="row.voidReason ?? 'Comprobante TR vigente.'"
                    >
                      <app-status-badge
                        [label]="row.voidedAt ? 'Anulada' : 'Vigente'"
                        [tone]="row.voidedAt ? 'neutral' : 'success'"
                      />
                    </span>
                  </td>
                  @if (canWrite()) {
                    <td class="text-right">
                      @if (!row.voidedAt) {
                        <button type="button" class="btn btn--danger-ghost btn--sm" (click)="openVoid(row)">
                          Anular
                        </button>
                      }
                    </td>
                  }
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </section>

    <app-dialog [(open)]="voidDialogOpen" title="Anular transferencia interna">
      <form id="void-transfer-form" class="stack" [formGroup]="voidForm" (ngSubmit)="confirmVoid()" novalidate>
        @if (voidTarget(); as target) {
          <p>¿Anular el comprobante <strong>{{ target.voucherCode }}</strong>? El periodo del movimiento debe seguir abierto.</p>
        }
        <div class="field">
          <label for="void-tr-reason">Motivo de anulación *</label>
          <input
            id="void-tr-reason"
            class="input"
            type="text"
            maxlength="255"
            formControlName="reason"
            placeholder="Ej. Error en cuenta destino"
            autofocus
          />
          @if (voidForm.controls.reason.touched && voidForm.controls.reason.invalid) {
            <span class="field__error">Escribe un motivo (mínimo 5 caracteres).</span>
          }
        </div>
        @if (voidError()) {
          <div class="alert alert--danger" role="alert">{{ voidError() }}</div>
        }
      </form>
      <div dialog-footer>
        <button type="button" class="btn btn--secondary" (click)="voidDialogOpen.set(false)">Cancelar</button>
        <button type="submit" form="void-transfer-form" class="btn btn--danger" [disabled]="voiding()">
          {{ voiding() ? 'Anulando…' : 'Confirmar anulación' }}
        </button>
      </div>
    </app-dialog>
  `,
})
export class InternalTransfersPanelComponent {
  private readonly repository = inject(AccountingSetupRepository);
  private readonly fb = inject(NonNullableFormBuilder);

  readonly transfers = input.required<readonly InternalTransferRow[]>();
  readonly overview = input<SetupOverview | undefined>();
  readonly year = input.required<number>();
  readonly canWrite = input(false);
  readonly create = output<void>();
  readonly voided = output<InternalTransferRow>();

  protected readonly voidDialogOpen = signal(false);
  protected readonly voidTarget = signal<InternalTransferRow | null>(null);
  protected readonly voiding = signal(false);
  protected readonly voidError = signal<string | null>(null);

  protected readonly voidForm = this.fb.group({
    reason: ['', [Validators.required, Validators.minLength(5), Validators.maxLength(255)]],
  });

  protected congregationScoped(): boolean {
    return this.overview()?.congregationScoped ?? true;
  }

  protected openVoid(row: InternalTransferRow): void {
    this.voidTarget.set(row);
    this.voidError.set(null);
    this.voidForm.reset({ reason: '' });
    this.voidDialogOpen.set(true);
  }

  protected async confirmVoid(): Promise<void> {
    const target = this.voidTarget();
    if (!target) {
      return;
    }
    if (this.voidForm.invalid) {
      this.voidForm.markAllAsTouched();
      return;
    }
    this.voiding.set(true);
    this.voidError.set(null);
    try {
      const updated = await firstValueFrom(
        this.repository.voidInternalTransfer(target.id, this.voidForm.controls.reason.value.trim()),
      );
      this.voidDialogOpen.set(false);
      this.voided.emit(updated);
    } catch (err) {
      this.voidError.set(userMessage(err));
    } finally {
      this.voiding.set(false);
    }
  }
}
