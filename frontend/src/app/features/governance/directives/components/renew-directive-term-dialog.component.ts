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
import { DirectiveTermRow } from '../data/directives.models';
import { DirectivesRepository } from '../data/directives.repository';

/** Close current term, open a new directive term, and optionally generate a handover document. */
@Component({
  selector: 'app-renew-directive-term-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DialogComponent, ReactiveFormsModule],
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
      gap: $space-3;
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
    <app-dialog [(open)]="open" title="Relevo de vigencia y acta de empalme" variant="wide">
      <form id="renew-term-form" class="stack" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        @if (activeTermLabel()) {
          <div class="alert" role="note">
            <span>
              Al confirmar se cerrará automáticamente la vigencia actual (<strong>{{ activeTermLabel() }}</strong>) y se abrirá la nueva.
            </span>
          </div>
        }

        <div class="form-grid">
          <div class="field">
            <label for="renew-label">Nombre de la nueva vigencia *</label>
            <input
              id="renew-label"
              class="input"
              type="text"
              maxlength="100"
              formControlName="label"
              placeholder="Ej. Vigencia 2027"
              autofocus
            />
            @if (form.controls.label.touched && form.controls.label.invalid) {
              <span class="field__error">Escribe la etiqueta de la vigencia (mínimo 2 caracteres).</span>
            }
          </div>

          <div class="field">
            <label for="renew-started">Inicio nueva vigencia *</label>
            <input id="renew-started" class="input" type="date" formControlName="startedOn" />
          </div>

          <div class="field">
            <label for="renew-prev-ended">Cierre vigencia anterior</label>
            <input id="renew-prev-ended" class="input" type="date" formControlName="previousEndedOn" />
          </div>

          <div class="field">
            <label for="renew-election">Fecha de elección</label>
            <input id="renew-election" class="input" type="date" formControlName="electionDate" />
          </div>
        </div>

        <div class="form-grid">
          <div class="field">
            <label for="renew-acta">Acta o soporte de elección</label>
            <input
              id="renew-acta"
              class="input"
              type="text"
              maxlength="120"
              formControlName="actaReference"
              placeholder="Ej. Acta Asamblea 12-2026"
            />
          </div>
          <div class="field">
            <label for="renew-notes">Notas generales</label>
            <input
              id="renew-notes"
              class="input"
              type="text"
              maxlength="500"
              formControlName="notes"
              placeholder="Observaciones de transición"
            />
          </div>
        </div>

        <div class="section-box">
          <span class="section-box__title">Acta de empalme</span>
          <label class="checkbox" for="renew-create-handover">
            <input id="renew-create-handover" type="checkbox" formControlName="createHandover" />
            <span>Generar borrador de acta de empalme con el saldo actual del fondo vinculado</span>
          </label>

          @if (form.controls.createHandover.value) {
            <div class="form-grid">
              <div class="field">
                <label for="renew-outgoing">Líder o tesorero saliente</label>
                <input id="renew-outgoing" class="input" type="text" maxlength="150" formControlName="outgoingLeaderName" />
              </div>
              <div class="field">
                <label for="renew-incoming">Líder o tesorero entrante</label>
                <input id="renew-incoming" class="input" type="text" maxlength="150" formControlName="incomingLeaderName" />
              </div>
              <div class="field">
                <label for="renew-witness">Pastor / Fiscal testigo</label>
                <input id="renew-witness" class="input" type="text" maxlength="150" formControlName="witnessName" />
              </div>
            </div>
            <div class="field">
              <label for="renew-observations">Observaciones del empalme</label>
              <textarea id="renew-observations" class="textarea" rows="2" formControlName="observations"></textarea>
            </div>
          }
        </div>

        @if (error()) {
          <div class="alert alert--danger" role="alert">{{ error() }}</div>
        }
      </form>

      <div dialog-footer>
        <button type="button" class="btn btn--secondary" (click)="open.set(false)">Cancelar</button>
        <button type="submit" form="renew-term-form" class="btn btn--primary" [disabled]="pending()">
          {{ pending() ? 'Registrando relevo…' : 'Registrar relevo' }}
        </button>
      </div>
    </app-dialog>
  `,
})
export class RenewDirectiveTermDialogComponent {
  private readonly repository = inject(DirectivesRepository);
  private readonly fb = inject(NonNullableFormBuilder);

  readonly open = model(false);
  readonly directiveId = input.required<number>();
  readonly activeTermLabel = input<string | null>(null);
  readonly renewed = output<DirectiveTermRow>();

  protected readonly pending = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly form = this.fb.group({
    label: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(100)]],
    startedOn: [new Date().toISOString().slice(0, 10), [Validators.required]],
    previousEndedOn: [''],
    electionDate: [''],
    actaReference: ['', [Validators.maxLength(120)]],
    notes: ['', [Validators.maxLength(500)]],
    createHandover: [true],
    outgoingLeaderName: ['', [Validators.maxLength(150)]],
    incomingLeaderName: ['', [Validators.maxLength(150)]],
    witnessName: ['', [Validators.maxLength(150)]],
    observations: [''],
  });

  constructor() {
    effect(() => {
      if (!this.open()) {
        return;
      }
      untracked(() => this.activeTermLabel());
      const today = new Date().toISOString().slice(0, 10);
      const nextYear = new Date().getFullYear() + 1;
      this.error.set(null);
      this.form.reset({
        label: `Vigencia ${nextYear}`,
        startedOn: today,
        previousEndedOn: today,
        electionDate: '',
        actaReference: '',
        notes: '',
        createHandover: true,
        outgoingLeaderName: '',
        incomingLeaderName: '',
        witnessName: '',
        observations: '',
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
      const term = await firstValueFrom(
        this.repository.renewTerm(this.directiveId(), {
          label: v.label.trim(),
          startedOn: v.startedOn,
          previousEndedOn: nullable(v.previousEndedOn),
          electionDate: nullable(v.electionDate),
          actaReference: nullable(v.actaReference),
          notes: nullable(v.notes),
          members: [],
          createHandover: v.createHandover,
          outgoingLeaderName: v.createHandover ? nullable(v.outgoingLeaderName) : null,
          incomingLeaderName: v.createHandover ? nullable(v.incomingLeaderName) : null,
          witnessName: v.createHandover ? nullable(v.witnessName) : null,
          observations: v.createHandover ? nullable(v.observations) : null,
        }),
      );
      this.renewed.emit(term);
      this.open.set(false);
    } catch (err) {
      this.error.set(userMessage(err));
    } finally {
      this.pending.set(false);
    }
  }
}

function nullable(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}
