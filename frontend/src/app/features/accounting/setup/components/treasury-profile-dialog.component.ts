import { ChangeDetectionStrategy, Component, effect, inject, model, output, signal, untracked } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { userMessage } from '../../../../core/errors/domain-error';
import { DialogComponent } from '../../../../shared/ui/dialog.component';
import { LoadingComponent } from '../../../../shared/ui/feedback.components';
import { TreasuryProfileView } from '../data/accounting-setup.models';
import { AccountingSetupRepository } from '../data/accounting-setup.repository';

function clean(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** Configura las sobrescrituras de firmantes, cédula del pastor y lema institucional impresos en actas y balances. */
@Component({
  selector: 'app-treasury-profile-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DialogComponent, LoadingComponent, ReactiveFormsModule],
  template: `
    <app-dialog [(open)]="open" variant="wide" title="Firmantes y membrete de tesorería">
      @if (loading()) {
        <app-loading label="Cargando ficha de tesorería…" />
      } @else {
        <form id="treasury-profile-form" class="stack" [formGroup]="form" (ngSubmit)="submit()" novalidate>
          <p class="text-muted text-small">
            Si dejas un campo vacío, el sistema toma automáticamente el nombre vigente del periodo pastoral y de la directiva local.
          </p>
          <div class="form-grid">
            <div class="field">
              <label for="tp-pastor">Pastor(a)</label>
              <input
                id="tp-pastor"
                class="input"
                type="text"
                maxlength="150"
                formControlName="pastorName"
                [placeholder]="resolvedHint(profile()?.resolved?.pastorName, 'Ej. Rev. Álvaro Mendoza')"
              />
            </div>
            <div class="field">
              <label for="tp-doc">Cédula del pastor</label>
              <input
                id="tp-doc"
                class="input mono"
                type="text"
                maxlength="40"
                formControlName="pastorDocument"
                [placeholder]="resolvedHint(profile()?.resolved?.pastorDocument, 'Ej. 73.123.456')"
              />
            </div>
            <div class="field">
              <label for="tp-place">Lugar de expedición</label>
              <input
                id="tp-place"
                class="input"
                type="text"
                maxlength="120"
                formControlName="pastorDocumentPlace"
                [placeholder]="resolvedHint(profile()?.resolved?.pastorDocumentPlace, 'Ej. El Carmen de Bolívar (Bol.)')"
              />
            </div>
            <div class="field">
              <label for="tp-treasurer">Tesorero(a)</label>
              <input
                id="tp-treasurer"
                class="input"
                type="text"
                maxlength="150"
                formControlName="treasurerName"
                [placeholder]="resolvedHint(profile()?.resolved?.treasurerName, 'Ej. Marta Lucía Ruiz')"
              />
            </div>
            <div class="field">
              <label for="tp-fiscal">Fiscal / Revisor</label>
              <input
                id="tp-fiscal"
                class="input"
                type="text"
                maxlength="150"
                formControlName="fiscalName"
                [placeholder]="resolvedHint(profile()?.resolved?.fiscalName, 'Ej. Carlos Eduardo Pérez')"
              />
            </div>
            <div class="field">
              <label for="tp-motto">Lema o cita institucional</label>
              <input
                id="tp-motto"
                class="input"
                type="text"
                maxlength="255"
                formControlName="motto"
                [placeholder]="resolvedHint(profile()?.resolved?.motto, 'Ej. «Servid a Jehová con alegría» · Sal 100:2')"
              />
            </div>
          </div>
          @if (error()) {
            <div class="alert alert--danger" role="alert">{{ error() }}</div>
          }
        </form>
      }
      <div dialog-footer>
        <button type="button" class="btn btn--secondary" (click)="open.set(false)">Cancelar</button>
        <button type="submit" form="treasury-profile-form" class="btn btn--primary" [disabled]="loading() || pending()">
          {{ pending() ? 'Guardando…' : 'Guardar firmantes' }}
        </button>
      </div>
    </app-dialog>
  `,
})
export class TreasuryProfileDialogComponent {
  private readonly repository = inject(AccountingSetupRepository);
  private readonly fb = inject(NonNullableFormBuilder);

  readonly open = model(false);
  readonly saved = output<TreasuryProfileView>();

  protected readonly loading = signal(false);
  protected readonly pending = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly profile = signal<TreasuryProfileView | null>(null);

  protected readonly form = this.fb.group({
    pastorName: ['', Validators.maxLength(150)],
    pastorDocument: ['', Validators.maxLength(40)],
    pastorDocumentPlace: ['', Validators.maxLength(120)],
    treasurerName: ['', Validators.maxLength(150)],
    fiscalName: ['', Validators.maxLength(150)],
    motto: ['', Validators.maxLength(255)],
  });

  constructor() {
    effect(() => {
      if (this.open()) {
        untracked(() => void this.load());
      }
    });
  }

  protected resolvedHint(value: string | null | undefined, example: string): string {
    return value ? `Automático: ${value}` : example;
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const current = await firstValueFrom(this.repository.getTreasuryProfile());
      this.profile.set(current);
      this.form.reset({
        pastorName: current.pastorName ?? '',
        pastorDocument: current.pastorDocument ?? '',
        pastorDocumentPlace: current.pastorDocumentPlace ?? '',
        treasurerName: current.treasurerName ?? '',
        fiscalName: current.fiscalName ?? '',
        motto: current.motto ?? '',
      });
    } catch (error) {
      this.error.set(userMessage(error));
    } finally {
      this.loading.set(false);
    }
  }

  protected async submit(): Promise<void> {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.pending()) {
      return;
    }
    const raw = this.form.getRawValue();
    this.pending.set(true);
    this.error.set(null);
    try {
      const updated = await firstValueFrom(
        this.repository.saveTreasuryProfile({
          pastorName: clean(raw.pastorName),
          pastorDocument: clean(raw.pastorDocument),
          pastorDocumentPlace: clean(raw.pastorDocumentPlace),
          treasurerName: clean(raw.treasurerName),
          fiscalName: clean(raw.fiscalName),
          motto: clean(raw.motto),
        }),
      );
      this.profile.set(updated);
      this.saved.emit(updated);
      this.open.set(false);
    } catch (error) {
      this.error.set(userMessage(error));
    } finally {
      this.pending.set(false);
    }
  }
}
