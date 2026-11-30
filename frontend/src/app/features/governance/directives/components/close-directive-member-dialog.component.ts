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
import { SearchableSelectComponent, SearchableSelectOption } from '../../../../shared/ui/searchable-select.component';
import { DirectiveMemberRow } from '../data/directives.models';
import { DirectivesRepository } from '../data/directives.repository';

/** Close an active directive member assignment without replacement. */
@Component({
  selector: 'app-close-directive-member-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DialogComponent, ReactiveFormsModule, SearchableSelectComponent],
  styles: `
    @use 'tokens' as *;

    .member-summary {
      padding: $space-3;
      background: $color-surface-2;
      border: 1px solid $color-border;
      border-radius: $radius-control;
      font-size: $font-size-sm;
    }
  `,
  template: `
    <app-dialog [(open)]="open" title="Retirar integrante de directiva">
      <form id="close-member-form" class="stack" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        @if (assignment(); as current) {
          <div class="member-summary">
            <div><strong>Integrante:</strong> {{ current.memberName }}</div>
            <div><strong>Cargo:</strong> {{ current.roleName }}</div>
          </div>
        }

        <div class="field">
          <label for="close-ended">Fecha de retiro *</label>
          <input id="close-ended" class="input" type="date" formControlName="endedOn" />
        </div>

        <div class="field">
          <label for="close-status">Estado de salida *</label>
          <app-searchable-select
            selectId="close-status"
            [options]="closeStatusOptions"
            formControlName="status"
          />
        </div>

        <div class="field">
          <label for="close-reason">Motivo del retiro *</label>
          <input
            id="close-reason"
            class="input"
            type="text"
            maxlength="255"
            formControlName="changeReason"
            placeholder="Ej. Traslado de ciudad / renuncia voluntaria"
            autofocus
          />
          @if (form.controls.changeReason.touched && form.controls.changeReason.invalid) {
            <span class="field__error">Escribe el motivo del retiro.</span>
          }
        </div>

        @if (error()) {
          <div class="alert alert--danger" role="alert">{{ error() }}</div>
        }
      </form>

      <div dialog-footer>
        <button type="button" class="btn btn--secondary" (click)="open.set(false)">Cancelar</button>
        <button type="submit" form="close-member-form" class="btn btn--danger" [disabled]="pending()">
          {{ pending() ? 'Registrando…' : 'Confirmar retiro' }}
        </button>
      </div>
    </app-dialog>
  `,
})
export class CloseDirectiveMemberDialogComponent {
  private readonly repository = inject(DirectivesRepository);
  private readonly fb = inject(NonNullableFormBuilder);

  readonly open = model(false);
  readonly directiveId = input.required<number>();
  readonly assignment = input<DirectiveMemberRow | null>(null);
  readonly closed = output<void>();

  protected readonly pending = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly closeStatusOptions: readonly SearchableSelectOption<'RESIGNED' | 'REMOVED'>[] = [
    { value: 'RESIGNED', label: 'Renuncia' },
    { value: 'REMOVED', label: 'Retirado por junta' },
  ];

  protected readonly form = this.fb.group({
    endedOn: [new Date().toISOString().slice(0, 10), [Validators.required]],
    status: ['RESIGNED' as 'RESIGNED' | 'REMOVED'],
    changeReason: ['', [Validators.required, Validators.maxLength(255)]],
  });

  constructor() {
    effect(() => {
      if (!this.open()) {
        return;
      }
      untracked(() => this.assignment());
      this.error.set(null);
      this.form.reset({
        endedOn: new Date().toISOString().slice(0, 10),
        status: 'RESIGNED',
        changeReason: '',
      });
    });
  }

  protected async submit(): Promise<void> {
    const assignment = this.assignment();
    if (!assignment) {
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    this.pending.set(true);
    this.error.set(null);
    try {
      await firstValueFrom(
        this.repository.closeMember(this.directiveId(), assignment.id, {
          endedOn: v.endedOn,
          status: v.status,
          changeReason: v.changeReason.trim(),
        }),
      );
      this.closed.emit();
      this.open.set(false);
    } catch (err) {
      this.error.set(userMessage(err));
    } finally {
      this.pending.set(false);
    }
  }
}
