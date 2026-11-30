import {
  ChangeDetectionStrategy,
  Component,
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
import { TreasuryHandoverRow } from '../data/accounting-setup.models';
import { AccountingSetupRepository } from '../data/accounting-setup.repository';

/** Create a formal digital handover acta capturing opening balances of funds and custody accounts. */
@Component({
  selector: 'app-treasury-handover-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DialogComponent, ReactiveFormsModule],
  styles: `
    @use 'tokens' as *;

    .form-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
      gap: $space-3;
    }
  `,
  template: `
    <app-dialog [(open)]="open" title="Registrar acta de entrega / empalme de tesorería" variant="wide">
      <form id="treasury-handover-form" class="stack" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <div class="alert" role="note">
          <span>
            El acta congelará en un documento formal los totales de apertura de fondos y cajas/bancos del año {{ year() }}. Podrás firmarla inmediatamente después de crearla.
          </span>
        </div>

        <div class="form-grid">
          <div class="field">
            <label for="th-effective">Fecha de corte / entrega *</label>
            <input id="th-effective" class="input" type="date" formControlName="effectiveOn" />
          </div>
          <div class="field">
            <label for="th-acta">Número o referencia de acta</label>
            <input
              id="th-acta"
              class="input"
              type="text"
              maxlength="120"
              formControlName="actaReference"
              placeholder="Ej. Acta Empalme 01-2026"
            />
          </div>
        </div>

        <div class="form-grid">
          <div class="field">
            <label for="th-outgoing">Tesorero saliente *</label>
            <input
              id="th-outgoing"
              class="input"
              type="text"
              maxlength="150"
              formControlName="outgoingTreasurerName"
              placeholder="Nombre completo saliente"
              autofocus
            />
            @if (form.controls.outgoingTreasurerName.touched && form.controls.outgoingTreasurerName.invalid) {
              <span class="field__error">Indica el nombre del tesorero saliente.</span>
            }
          </div>
          <div class="field">
            <label for="th-incoming">Tesorero entrante *</label>
            <input
              id="th-incoming"
              class="input"
              type="text"
              maxlength="150"
              formControlName="incomingTreasurerName"
              placeholder="Nombre completo entrante"
            />
            @if (form.controls.incomingTreasurerName.touched && form.controls.incomingTreasurerName.invalid) {
              <span class="field__error">Indica el nombre del tesorero entrante.</span>
            }
          </div>
        </div>

        <div class="form-grid">
          <div class="field">
            <label for="th-pastor">Pastor que avala (opcional)</label>
            <input id="th-pastor" class="input" type="text" maxlength="150" formControlName="pastorName" />
          </div>
          <div class="field">
            <label for="th-fiscal">Revisor / Fiscal (opcional)</label>
            <input id="th-fiscal" class="input" type="text" maxlength="150" formControlName="fiscalName" />
          </div>
        </div>

        <div class="field">
          <label for="th-notes">Observaciones, novedades o soportes entregados</label>
          <textarea
            id="th-notes"
            class="textarea"
            rows="3"
            formControlName="notes"
            placeholder="Detalle de talonarios, llaves de caja, extractos bancarios o compromisos pendientes"
          ></textarea>
        </div>

        @if (error()) {
          <div class="alert alert--danger" role="alert">{{ error() }}</div>
        }
      </form>

      <div dialog-footer>
        <button type="button" class="btn btn--secondary" (click)="open.set(false)">Cancelar</button>
        <button type="submit" form="treasury-handover-form" class="btn btn--primary" [disabled]="pending()">
          {{ pending() ? 'Guardando acta…' : 'Crear acta de empalme' }}
        </button>
      </div>
    </app-dialog>
  `,
})
export class TreasuryHandoverDialogComponent {
  private readonly repository = inject(AccountingSetupRepository);
  private readonly fb = inject(NonNullableFormBuilder);

  readonly open = model(false);
  readonly year = input.required<number>();
  readonly defaultEffectiveOn = input<string | null>(null);
  readonly defaultActaReference = input<string | null>(null);
  readonly created = output<TreasuryHandoverRow>();

  protected readonly pending = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly form = this.fb.group({
    effectiveOn: [new Date().toISOString().slice(0, 10), [Validators.required]],
    actaReference: ['', [Validators.maxLength(120)]],
    outgoingTreasurerName: ['', [Validators.required, Validators.maxLength(150)]],
    incomingTreasurerName: ['', [Validators.required, Validators.maxLength(150)]],
    pastorName: ['', [Validators.maxLength(150)]],
    fiscalName: ['', [Validators.maxLength(150)]],
    notes: [''],
  });

  constructor() {
    effect(() => {
      if (!this.open()) {
        return;
      }
      const eff = untracked(() => this.defaultEffectiveOn()) ?? `${untracked(() => this.year())}-01-01`;
      const acta = untracked(() => this.defaultActaReference()) ?? '';
      this.error.set(null);
      this.form.reset({
        effectiveOn: eff,
        actaReference: acta,
        outgoingTreasurerName: '',
        incomingTreasurerName: '',
        pastorName: '',
        fiscalName: '',
        notes: '',
      });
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
      const handover = await firstValueFrom(
        this.repository.createTreasuryHandover({
          year: this.year(),
          effectiveOn: v.effectiveOn,
          actaReference: v.actaReference.trim() || null,
          outgoingTreasurerName: v.outgoingTreasurerName.trim(),
          incomingTreasurerName: v.incomingTreasurerName.trim(),
          pastorName: v.pastorName.trim() || null,
          fiscalName: v.fiscalName.trim() || null,
          notes: v.notes.trim() || null,
        }),
      );
      this.created.emit(handover);
      this.open.set(false);
    } catch (err) {
      this.error.set(userMessage(err));
    } finally {
      this.pending.set(false);
    }
  }
}
