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
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { userMessage } from '../../../../core/errors/domain-error';
import { formatMoney } from '../../../../shared/pipes/money.pipe';
import { DialogComponent } from '../../../../shared/ui/dialog.component';
import { SearchableSelectComponent, SearchableSelectOption } from '../../../../shared/ui/searchable-select.component';
import { BUDGET_TYPE_LABELS, BudgetType } from '../../data/accounting.models';
import {
  BUDGET_FREQUENCY_LABELS,
  BUDGET_FREQUENCY_MULTIPLIERS,
  BUDGET_FREQUENCY_OPTIONS,
  BudgetAccountOption,
  BudgetFrequency,
  BudgetLineRow,
  BudgetOption,
} from '../data/budget.models';
import { BudgetRepository } from '../data/budget.repository';

/** Add or edit a budget line: account + fund (the committee on a committee budget), annual > 0. */
@Component({
  selector: 'app-budget-line-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DialogComponent, ReactiveFormsModule, RouterLink, SearchableSelectComponent],
  template: `
    <app-dialog [(open)]="open" [title]="title()">
      <form id="budget-line-form" class="stack" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <p class="text-muted text-small">Una línea por cuenta y {{ isCommittee() ? 'comité' : 'fondo' }}. Los campos con * son obligatorios.</p>
        <div class="field">
          <label for="budget-line-fund">{{ isCommittee() ? 'Comité *' : 'Fondo *' }}</label>
          <app-searchable-select
            selectId="budget-line-fund"
            [placeholder]="isCommittee() ? 'Selecciona un comité' : 'Selecciona un fondo'"
            [options]="fundOptions()"
            [invalid]="form.controls.fundId.touched && form.controls.fundId.invalid"
            formControlName="fundId"
          />
          @if (form.controls.fundId.touched && form.controls.fundId.invalid) {
            <span class="field__error">{{ isCommittee() ? 'Selecciona el comité de la línea.' : 'Selecciona el fondo de la línea.' }}</span>
          }
        </div>
        <div class="field">
          <label for="budget-line-account">Cuenta *</label>
          <app-searchable-select
            selectId="budget-line-account"
            placeholder="Selecciona una cuenta"
            [options]="accountOptions()"
            [invalid]="form.controls.accountId.touched && form.controls.accountId.invalid"
            ariaDescribedBy="budget-line-account-help"
            formControlName="accountId"
          />
          <span id="budget-line-account-help" class="field__hint">
            Solo cuentas imputables. ¿Falta una? Créala en <a routerLink="/accounting/setup">Configuración contable</a>.
          </span>
          @if (form.controls.accountId.touched && form.controls.accountId.invalid) {
            <span class="field__error">Selecciona una cuenta imputable.</span>
          }
        </div>
        <div class="field">
          <label for="budget-line-frequency">Periodicidad *</label>
          <app-searchable-select
            selectId="budget-line-frequency"
            placeholder="Selecciona la periodicidad"
            [options]="frequencyOptions"
            ariaDescribedBy="budget-line-frequency-help"
            formControlName="frequency"
            (valueChange)="onPeriodOrFrequencyChange()"
          />
          <span id="budget-line-frequency-help" class="field__hint">
            Define cuántas veces al año se presupuesta este concepto para proyectar el total anual.
          </span>
        </div>
        <div class="form-grid">
          <div class="field">
            <label for="budget-line-period">{{ periodLabel() }}</label>
            <input
              id="budget-line-period"
              class="input mono"
              type="number"
              inputmode="numeric"
              min="1"
              step="1"
              formControlName="periodAmount"
              aria-describedby="budget-line-period-help"
              (input)="onPeriodOrFrequencyChange()"
            />
            <span id="budget-line-period-help" class="field__hint">{{ periodHelp() }}</span>
            @if (form.controls.periodAmount.touched && form.controls.periodAmount.invalid) {
              <span class="field__error">Si lo indicas, debe ser mayor que cero.</span>
            }
          </div>
          <div class="field">
            <label for="budget-line-annual">Valor anual (COP) *</label>
            <input id="budget-line-annual" class="input mono" type="number" inputmode="numeric" min="1" step="1" formControlName="annualAmount" aria-describedby="budget-line-annual-help" />
            <span id="budget-line-annual-help" class="field__hint">{{ annualHelp() }}</span>
            @if (form.controls.annualAmount.touched && form.controls.annualAmount.invalid) {
              <span class="field__error">Ingresa un valor anual mayor que cero.</span>
            }
          </div>
        </div>
        @if (error()) {
          <div class="alert alert--danger" role="alert">{{ error() }}</div>
        }
      </form>
      <div dialog-footer>
        <button type="button" class="btn btn--secondary" (click)="open.set(false)">Cancelar</button>
        <button type="submit" form="budget-line-form" class="btn btn--primary" [disabled]="pending()">
          {{ pending() ? 'Guardando…' : 'Guardar línea' }}
        </button>
      </div>
    </app-dialog>
  `,
})
export class BudgetLineDialogComponent {
  private readonly repository = inject(BudgetRepository);
  private readonly fb = inject(NonNullableFormBuilder);

  readonly open = model(false);
  /** Null to add a line. */
  readonly line = input<BudgetLineRow | null>(null);
  readonly type = input.required<BudgetType>();
  readonly year = input.required<number>();
  readonly accounts = input.required<readonly BudgetAccountOption[]>();
  readonly funds = input.required<readonly BudgetOption[]>();
  readonly saved = output<BudgetLineRow>();

  protected readonly pending = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly frequencyOptions = BUDGET_FREQUENCY_OPTIONS;
  protected readonly isCommittee = computed(() => this.type() === 'COMMITTEE');
  protected readonly fundOptions = computed<readonly SearchableSelectOption<number>[]>(() =>
    this.funds().map((fund) => ({ value: fund.id, label: fund.label })),
  );
  protected readonly accountOptions = computed<readonly SearchableSelectOption<number>[]>(() =>
    this.accounts().map((account) => ({ value: account.id, label: account.label })),
  );
  protected readonly title = computed(
    () => `${this.line() ? 'Editar línea' : 'Nueva línea'} · ${BUDGET_TYPE_LABELS[this.type()].toLowerCase()} ${this.year()}`,
  );

  protected readonly form = this.fb.group({
    fundId: this.fb.control<number | null>(null, Validators.required),
    accountId: this.fb.control<number | null>(null, Validators.required),
    frequency: this.fb.control<BudgetFrequency>('MONTHLY', Validators.required),
    periodAmount: this.fb.control<number | null>(null, Validators.min(1)),
    annualAmount: this.fb.control<number | null>(null, [Validators.required, Validators.min(1)]),
  });

  private readonly annual = toSignal(this.form.controls.annualAmount.valueChanges, { initialValue: null });
  private readonly frequency = toSignal(this.form.controls.frequency.valueChanges, { initialValue: 'MONTHLY' as BudgetFrequency });

  protected readonly periodLabel = computed(() =>
    this.frequency() === 'MONTHLY' ? 'Valor mensual (opcional)' : 'Valor por periodo (opcional)',
  );

  protected readonly periodHelp = computed(() => {
    const freq = this.frequency() ?? 'MONTHLY';
    const mult = BUDGET_FREQUENCY_MULTIPLIERS[freq];
    return `Si lo indicas, el valor anual se calcula automáticamente (×${mult}).`;
  });

  protected readonly annualHelp = computed(() => {
    const annual = Number(this.annual() ?? 0);
    const freq = this.frequency() ?? 'MONTHLY';
    const mult = BUDGET_FREQUENCY_MULTIPLIERS[freq];
    if (annual <= 0) {
      return `Monto total del año para esta cuenta y ${this.isCommittee() ? 'comité' : 'fondo'}.`;
    }
    const perPeriod = formatMoney(Math.round(annual / mult));
    if (mult === 12) {
      return `Equivale a ${perPeriod} por mes.`;
    }
    return `Equivale a ${perPeriod} por periodo (${BUDGET_FREQUENCY_LABELS[freq]}) · ${formatMoney(Math.round(annual / 12))} al mes.`;
  });

  constructor() {
    effect(() => {
      if (this.open()) {
        untracked(() => this.reset());
      }
    });
  }

  protected onPeriodOrFrequencyChange(): void {
    const periodRaw = this.form.controls.periodAmount.value;
    if (periodRaw === null || String(periodRaw) === '') {
      return;
    }
    const periodValue = Number(periodRaw);
    if (!Number.isFinite(periodValue) || periodValue <= 0) {
      return;
    }
    const freq = this.form.controls.frequency.value ?? 'MONTHLY';
    const multiplier = BUDGET_FREQUENCY_MULTIPLIERS[freq];
    const computedAnnual = Math.round(periodValue * multiplier * 100) / 100;
    this.form.controls.annualAmount.setValue(computedAnnual);
  }

  protected async submit(): Promise<void> {
    this.form.markAllAsTouched();
    const value = this.form.getRawValue();
    if (this.form.invalid || value.accountId === null || value.fundId === null || value.annualAmount === null || this.pending()) {
      return;
    }
    const periodValue =
      value.periodAmount === null || String(value.periodAmount) === '' ? null : Number(value.periodAmount);
    const annualAmount = Number(value.annualAmount);
    const monthly =
      value.frequency === 'MONTHLY' && periodValue !== null
        ? Math.min(periodValue, annualAmount)
        : null;
    this.pending.set(true);
    this.error.set(null);
    try {
      const row = await firstValueFrom(
        this.repository.saveLine({
          id: this.line()?.id ?? null,
          year: this.year(),
          type: this.type(),
          accountId: value.accountId,
          fundId: value.fundId,
          frequency: value.frequency,
          annualAmount,
          monthlyAmount: monthly,
        }),
      );
      this.saved.emit(row);
      this.open.set(false);
    } catch (error) {
      this.error.set(userMessage(error));
    } finally {
      this.pending.set(false);
    }
  }

  private reset(): void {
    const line = this.line();
    const freq: BudgetFrequency = line?.frequency ?? 'MONTHLY';
    const multiplier = BUDGET_FREQUENCY_MULTIPLIERS[freq];
    const initialPeriod = line
      ? line.monthlyAmount ??
        (freq !== 'MONTHLY' ? Math.round((line.annualAmount / multiplier) * 100) / 100 : null)
      : null;
    this.error.set(null);
    this.form.reset({
      fundId: line?.fundId ?? null,
      accountId: line?.accountId ?? null,
      frequency: freq,
      periodAmount: initialPeriod,
      annualAmount: line?.annualAmount ?? null,
    });
  }
}
