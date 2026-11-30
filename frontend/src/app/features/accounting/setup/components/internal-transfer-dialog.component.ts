import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { userMessage } from '../../../../core/errors/domain-error';
import { DialogComponent } from '../../../../shared/ui/dialog.component';
import { SearchableSelectComponent, SearchableSelectOption } from '../../../../shared/ui/searchable-select.component';
import { FundRow, InternalTransferRow, TreasuryAccountRow } from '../data/accounting-setup.models';
import { AccountingSetupRepository } from '../data/accounting-setup.repository';

/** Register an internal transfer (TR) between funds and/or custody accounts. */
@Component({
  selector: 'app-internal-transfer-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DialogComponent, ReactiveFormsModule, SearchableSelectComponent],
  styles: `
    @use 'tokens' as *;

    .form-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
      gap: $space-3;
    }

    .section-box {
      display: flex;
      flex-direction: column;
      gap: $space-2;
      padding: $space-3;
      background: $color-surface-2;
      border: 1px solid $color-border;
      border-radius: $radius-control;
    }

    .section-box__title {
      font-size: $font-size-xs;
      font-weight: $font-weight-bold;
      color: $color-ink-muted;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
  `,
  template: `
    <app-dialog [(open)]="open" title="Nueva transferencia interna (TR)" variant="wide">
      <form id="internal-transfer-form" class="stack" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <div class="form-grid">
          <div class="field">
            <label for="tr-posted">Fecha del traslado *</label>
            <input id="tr-posted" class="input" type="date" formControlName="postedOn" />
          </div>
          <div class="field">
            <label for="tr-amount">Monto (COP) *</label>
            <input
              id="tr-amount"
              class="input"
              type="number"
              inputmode="decimal"
              min="1"
              step="0.01"
              formControlName="amount"
              autofocus
            />
            @if (form.controls.amount.touched && form.controls.amount.invalid) {
              <span class="field__error">Ingresa un monto mayor a cero.</span>
            }
          </div>
        </div>

        <div class="section-box">
          <span class="section-box__title">Traslado entre cajas / bancos (opcional)</span>
          <div class="form-grid">
            <div class="field">
              <label for="tr-from-acc">Caja / Banco origen</label>
              <app-searchable-select
                selectId="tr-from-acc"
                [options]="treasuryAccountSelectOptions()"
                formControlName="fromTreasuryAccountId"
              />
            </div>
            <div class="field">
              <label for="tr-to-acc">Caja / Banco destino</label>
              <app-searchable-select
                selectId="tr-to-acc"
                [options]="treasuryAccountSelectOptions()"
                formControlName="toTreasuryAccountId"
              />
            </div>
          </div>
        </div>

        <div class="section-box">
          <span class="section-box__title">Traslado entre fondos o directivas (opcional)</span>
          <div class="form-grid">
            <div class="field">
              <label for="tr-from-fund">Fondo origen</label>
              <app-searchable-select
                selectId="tr-from-fund"
                [options]="fundSelectOptions()"
                formControlName="fromFundId"
              />
            </div>
            <div class="field">
              <label for="tr-to-fund">Fondo destino</label>
              <app-searchable-select
                selectId="tr-to-fund"
                [options]="fundSelectOptions()"
                formControlName="toFundId"
              />
            </div>
          </div>
        </div>

        <div class="field">
          <label for="tr-desc">Concepto / soporte *</label>
          <input
            id="tr-desc"
            class="input"
            type="text"
            maxlength="255"
            formControlName="description"
            placeholder="Ej. Consignación de caja general a Bancolombia o traslado entre comités"
          />
          @if (form.controls.description.touched && form.controls.description.invalid) {
            <span class="field__error">Describe el motivo del traslado (3 a 255 caracteres).</span>
          }
        </div>

        @if (error()) {
          <div class="alert alert--danger" role="alert">{{ error() }}</div>
        }
      </form>

      <div dialog-footer>
        <button type="button" class="btn btn--secondary" (click)="open.set(false)">Cancelar</button>
        <button type="submit" form="internal-transfer-form" class="btn btn--primary" [disabled]="pending()">
          {{ pending() ? 'Registrando…' : 'Registrar transferencia TR' }}
        </button>
      </div>
    </app-dialog>
  `,
})
export class InternalTransferDialogComponent {
  private readonly repository = inject(AccountingSetupRepository);
  private readonly fb = inject(NonNullableFormBuilder);

  readonly open = model(false);
  readonly funds = input<readonly FundRow[]>([]);
  readonly treasuryAccounts = input<readonly TreasuryAccountRow[]>([]);
  readonly today = input('');
  readonly created = output<InternalTransferRow>();

  protected readonly pending = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly treasuryAccountSelectOptions = computed<readonly SearchableSelectOption<number | null>[]>(() => [
    { value: null, label: 'Sin cambio de custodia' },
    ...this.treasuryAccounts().map((acc) => ({ value: acc.id, label: acc.name })),
  ]);
  protected readonly fundSelectOptions = computed<readonly SearchableSelectOption<number | null>[]>(() => [
    { value: null, label: 'Sin cambio de fondo' },
    ...this.funds().map((fund) => ({ value: fund.id, label: fund.name })),
  ]);

  protected readonly form = this.fb.group({
    postedOn: [new Date().toISOString().slice(0, 10), [Validators.required]],
    amount: [0, [Validators.required, Validators.min(1)]],
    fromFundId: this.fb.control<number | null>(null),
    toFundId: this.fb.control<number | null>(null),
    fromTreasuryAccountId: this.fb.control<number | null>(null),
    toTreasuryAccountId: this.fb.control<number | null>(null),
    description: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(255)]],
  });

  constructor() {
    effect(() => {
      if (!this.open()) {
        return;
      }
      const date = untracked(() => this.today()) || new Date().toISOString().slice(0, 10);
      this.error.set(null);
      this.form.reset({
        postedOn: date,
        amount: 0,
        fromFundId: null,
        toFundId: null,
        fromTreasuryAccountId: null,
        toTreasuryAccountId: null,
        description: '',
      });
    });
  }

  protected async submit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const hasFundPair = v.fromFundId !== null && v.toFundId !== null;
    const hasPartialFund = (v.fromFundId === null) !== (v.toFundId === null);
    const hasAccountPair = v.fromTreasuryAccountId !== null && v.toTreasuryAccountId !== null;
    const hasPartialAccount = (v.fromTreasuryAccountId === null) !== (v.toTreasuryAccountId === null);

    if (hasPartialFund || hasPartialAccount || (!hasFundPair && !hasAccountPair)) {
      this.error.set('Completa origen y destino en al menos uno de los bloques (cajas/bancos o fondos).');
      return;
    }
    if (hasFundPair && v.fromFundId === v.toFundId) {
      this.error.set('El fondo origen y destino deben ser distintos.');
      return;
    }
    if (hasAccountPair && v.fromTreasuryAccountId === v.toTreasuryAccountId) {
      this.error.set('La caja/banco origen y destino deben ser distintas.');
      return;
    }

    this.pending.set(true);
    this.error.set(null);
    try {
      const row = await firstValueFrom(
        this.repository.createInternalTransfer({
          postedOn: v.postedOn,
          amount: Number(v.amount),
          fromFundId: v.fromFundId,
          toFundId: v.toFundId,
          fromTreasuryAccountId: v.fromTreasuryAccountId,
          toTreasuryAccountId: v.toTreasuryAccountId,
          description: v.description.trim(),
        }),
      );
      this.created.emit(row);
      this.open.set(false);
    } catch (err) {
      this.error.set(userMessage(err));
    } finally {
      this.pending.set(false);
    }
  }
}
