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
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { userMessage } from '../../../../core/errors/domain-error';
import { DialogComponent } from '../../../../shared/ui/dialog.component';
import { SearchableSelectComponent, SearchableSelectOption } from '../../../../shared/ui/searchable-select.component';
import {
  DirectiveOption,
  TREASURY_ACCOUNT_KIND_LABELS,
  TreasuryAccountKind,
  TreasuryAccountRow,
} from '../data/accounting-setup.models';
import { AccountingSetupRepository } from '../data/accounting-setup.repository';

const KINDS: readonly TreasuryAccountKind[] = ['CASH_BOX', 'PETTY_CASH', 'BANK_ACCOUNT', 'DIGITAL_WALLET'];

/** Create or edit a congregation custody account (cash box, petty cash, bank account or digital wallet). */
@Component({
  selector: 'app-treasury-account-form-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DialogComponent, ReactiveFormsModule, SearchableSelectComponent],
  styles: `
    @use 'tokens' as *;

    .form-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
      gap: $space-3;
    }
  `,
  template: `
    <app-dialog [(open)]="open" [title]="account() ? 'Editar caja o cuenta' : 'Nueva caja o cuenta bancaria'">
      <form id="treasury-account-form" class="stack" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <div class="form-grid">
          <div class="field">
            <label for="ta-kind">Tipo *</label>
            <app-searchable-select selectId="ta-kind" [options]="kinds" formControlName="kind" />
          </div>
          <div class="field">
            <label for="ta-name">Nombre *</label>
            <input
              id="ta-name"
              class="input"
              type="text"
              maxlength="120"
              formControlName="name"
              placeholder="Ej. Caja General / Bancolombia Ahorros"
              autofocus
            />
            @if (form.controls.name.touched && form.controls.name.invalid) {
              <span class="field__error">Escribe un nombre entre 2 y 120 caracteres.</span>
            }
          </div>
        </div>

        <div class="form-grid">
          <div class="field">
            <label for="ta-institution">Banco o entidad (opcional)</label>
            <input
              id="ta-institution"
              class="input"
              type="text"
              maxlength="120"
              formControlName="institutionName"
              placeholder="Ej. Bancolombia / Nequi / Davivienda"
            />
          </div>
          <div class="field">
            <label for="ta-mask">Últimos dígitos / referencia</label>
            <input
              id="ta-mask"
              class="input"
              type="text"
              maxlength="40"
              formControlName="accountMask"
              placeholder="Ej. ****4821"
            />
          </div>
        </div>

        <div class="form-grid">
          <div class="field">
            <label for="ta-currency">Moneda</label>
            <input id="ta-currency" class="input" type="text" maxlength="3" formControlName="currencyCode" />
          </div>
          <div class="field">
            <label for="ta-responsible">Custodio o responsable</label>
            <input
              id="ta-responsible"
              class="input"
              type="text"
              maxlength="150"
              formControlName="responsibleName"
              placeholder="Nombre del tesorero o responsable"
            />
          </div>
        </div>

        @if (directives().length > 0) {
          <div class="field">
            <label for="ta-directive">Directiva o comité asociado (opcional)</label>
            <app-searchable-select
              selectId="ta-directive"
              [options]="directiveOptions()"
              formControlName="directiveId"
            />
          </div>
        }

        @if (account()) {
          <label class="checkbox" for="ta-active">
            <input id="ta-active" type="checkbox" formControlName="isActive" />
            <span>Cuenta o caja activa</span>
          </label>
        }

        @if (error()) {
          <div class="alert alert--danger" role="alert">{{ error() }}</div>
        }
      </form>

      <div dialog-footer>
        <button type="button" class="btn btn--secondary" (click)="open.set(false)">Cancelar</button>
        <button type="submit" form="treasury-account-form" class="btn btn--primary" [disabled]="pending()">
          {{ pending() ? 'Guardando…' : 'Guardar cuenta' }}
        </button>
      </div>
    </app-dialog>
  `,
})
export class TreasuryAccountFormDialogComponent {
  private readonly repository = inject(AccountingSetupRepository);
  private readonly fb = inject(NonNullableFormBuilder);

  readonly open = model(false);
  readonly account = input<TreasuryAccountRow | null>(null);
  readonly directives = input<readonly DirectiveOption[]>([]);
  readonly saved = output<TreasuryAccountRow>();

  protected readonly pending = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly kinds: readonly SearchableSelectOption<TreasuryAccountKind>[] = KINDS.map((value) => ({
    value,
    label: TREASURY_ACCOUNT_KIND_LABELS[value],
  }));
  protected readonly directiveOptions = computed<readonly SearchableSelectOption<number | null>[]>(() => [
    { value: null, label: 'Custodia general de la sede' },
    ...this.directives().map((dir) => ({ value: dir.id, label: dir.name })),
  ]);

  protected readonly form = this.fb.group({
    kind: ['CASH_BOX' as TreasuryAccountKind, [Validators.required]],
    name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(120)]],
    institutionName: ['', [Validators.maxLength(120)]],
    accountMask: ['', [Validators.maxLength(40)]],
    currencyCode: ['COP', [Validators.required, Validators.maxLength(3)]],
    responsibleName: ['', [Validators.maxLength(150)]],
    directiveId: this.fb.control<number | null>(null),
    isActive: [true],
  });

  constructor() {
    effect(() => {
      if (!this.open()) {
        return;
      }
      const current = untracked(() => this.account());
      this.error.set(null);
      if (current) {
        this.form.reset({
          kind: current.kind,
          name: current.name,
          institutionName: current.institutionName ?? '',
          accountMask: current.accountMask ?? '',
          currencyCode: current.currencyCode,
          responsibleName: current.responsibleName ?? '',
          directiveId: current.directiveId,
          isActive: current.isActive,
        });
      } else {
        this.form.reset({
          kind: 'CASH_BOX',
          name: '',
          institutionName: '',
          accountMask: '',
          currencyCode: 'COP',
          responsibleName: '',
          directiveId: null,
          isActive: true,
        });
      }
    });
  }

  protected async submit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    this.pending.set(true);
    this.error.set(null);
    try {
      const saved = await firstValueFrom(
        this.repository.saveTreasuryAccount({
          id: this.account()?.id ?? null,
          kind: v.kind,
          name: v.name.trim(),
          institutionName: v.institutionName.trim() || null,
          accountMask: v.accountMask.trim() || null,
          currencyCode: v.currencyCode.trim().toUpperCase() || 'COP',
          responsibleName: v.responsibleName.trim() || null,
          directiveId: v.directiveId,
          isActive: v.isActive,
        }),
      );
      this.saved.emit(saved);
      this.open.set(false);
    } catch (err) {
      this.error.set(userMessage(err));
    } finally {
      this.pending.set(false);
    }
  }
}
