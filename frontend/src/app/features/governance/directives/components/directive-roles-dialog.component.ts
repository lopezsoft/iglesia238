import { ChangeDetectionStrategy, Component, inject, input, model, output, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { userMessage } from '../../../../core/errors/domain-error';
import { DialogComponent } from '../../../../shared/ui/dialog.component';
import { StatusBadgeComponent } from '../../../../shared/ui/status-badge.component';
import { DirectiveRoleItem } from '../data/directives.models';
import { DirectivesRepository } from '../data/directives.repository';

/** View denomination directive roles and add custom roles when permitted. */
@Component({
  selector: 'app-directive-roles-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DialogComponent, ReactiveFormsModule, StatusBadgeComponent],
  styles: `
    @use 'tokens' as *;

    .role-form {
      display: grid;
      grid-template-columns: 1fr auto;
      gap: $space-3;
      align-items: end;
      padding: $space-3;
      background: $color-surface-2;
      border: 1px solid $color-border;
      border-radius: $radius-control;
    }

    @media (max-width: 640px) {
      .role-form {
        grid-template-columns: 1fr;
      }
    }
  `,
  template: `
    <app-dialog [(open)]="open" title="Catálogo de cargos de directiva" variant="wide">
      <div class="stack">
        <div class="table-wrap">
          <table class="table">
            <thead>
              <tr>
                <th scope="col">Cargo</th>
                <th scope="col">Regla</th>
                <th scope="col">Estado</th>
              </tr>
            </thead>
            <tbody>
              @for (role of roles(); track role.id) {
                <tr>
                  <td>
                    <strong>{{ role.name }}</strong>
                    <span class="text-muted text-small"> · {{ role.code }}</span>
                  </td>
                  <td>
                    <app-status-badge
                      [label]="role.isExclusive ? 'Exclusivo (1 titular)' : 'Múltiple (varios)'"
                      [tone]="role.isExclusive ? 'indigo' : 'cyan'"
                    />
                  </td>
                  <td>
                    <app-status-badge
                      [label]="role.isActive ? 'Activo' : 'Inactivo'"
                      [tone]="role.isActive ? 'success' : 'neutral'"
                    />
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>

        @if (canManage()) {
          <form class="stack role-form" [formGroup]="form" (ngSubmit)="submit()" novalidate>
            <div class="stack">
              <div class="field">
                <label for="role-name">Agregar cargo adicional *</label>
                <input
                  id="role-name"
                  class="input"
                  type="text"
                  maxlength="100"
                  formControlName="name"
                  placeholder="Ej. Secretario(a) de actas"
                />
              </div>
              <label class="checkbox" for="role-exclusive">
                <input id="role-exclusive" type="checkbox" formControlName="isExclusive" />
                <span>Cargo exclusivo (máximo un integrante vigente por periodo)</span>
              </label>
            </div>
            <button type="submit" class="btn btn--primary" [disabled]="pending()">
              {{ pending() ? 'Agregando…' : 'Agregar cargo' }}
            </button>
          </form>
        }

        @if (error()) {
          <div class="alert alert--danger" role="alert">{{ error() }}</div>
        }
      </div>

      <div dialog-footer>
        <button type="button" class="btn btn--secondary" (click)="open.set(false)">Cerrar</button>
      </div>
    </app-dialog>
  `,
})
export class DirectiveRolesDialogComponent {
  private readonly repository = inject(DirectivesRepository);
  private readonly fb = inject(NonNullableFormBuilder);

  readonly open = model(false);
  readonly roles = input.required<readonly DirectiveRoleItem[]>();
  readonly canManage = input(false);
  readonly created = output<DirectiveRoleItem>();

  protected readonly pending = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly form = this.fb.group({
    name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(100)]],
    isExclusive: [false],
  });

  protected async submit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    this.pending.set(true);
    this.error.set(null);
    try {
      const role = await firstValueFrom(
        this.repository.createRole({
          name: v.name.trim(),
          isExclusive: v.isExclusive,
        }),
      );
      this.form.reset({ name: '', isExclusive: false });
      this.created.emit(role);
    } catch (err) {
      this.error.set(userMessage(err));
    } finally {
      this.pending.set(false);
    }
  }
}
