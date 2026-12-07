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
import { userMessage } from '../../../core/errors/domain-error';
import { DialogComponent } from '../../../shared/ui/dialog.component';
import { SearchableSelectComponent, SearchableSelectOption } from '../../../shared/ui/searchable-select.component';
import { CongregationSpace, SPACE_COLOR_OPTIONS } from '../data/planning.models';
import { PlanningRepository } from '../data/planning.repository';

/** Manage congregation spaces/venues (Templo Principal, Salones, etc.) and exclusivity flags. */
@Component({
  selector: 'app-spaces-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DialogComponent, ReactiveFormsModule, SearchableSelectComponent],
  styles: `
    @use 'tokens' as *;

    .spaces-list {
      display: flex;
      flex-direction: column;
      gap: $space-2;
      max-height: 15rem;
      overflow-y: auto;
    }

    .space-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: $space-3;
      padding: $space-2 $space-3;
      border: 1px solid $color-border;
      border-radius: $radius-control;
      background: $color-surface;
    }

    .space-row__main {
      display: flex;
      align-items: center;
      gap: $space-2;
      min-width: 0;
    }

    .space-swatch {
      width: 0.75rem;
      height: 0.75rem;
      border-radius: $radius-pill;
      flex: none;
      background: var(--cal-tone-0-fg);

      &[data-token='blue'] { background: var(--cal-tone-0-fg); }
      &[data-token='indigo'] { background: var(--cal-tone-1-fg); }
      &[data-token='emerald'] { background: var(--cal-tone-2-fg); }
      &[data-token='amber'] { background: var(--cal-tone-3-fg); }
      &[data-token='cyan'] { background: var(--cal-tone-4-fg); }
      &[data-token='coral'] { background: var(--cal-tone-5-fg); }
      &[data-token='purple'] { background: var(--cal-tone-6-fg); }
      &[data-token='slate'] { background: var(--cal-tone-7-fg); }
    }

    .space-form-card {
      padding: $space-3;
      background: $color-surface-2;
      border: 1px solid $color-border;
      border-radius: $radius-control;
    }
  `,
  template: `
    <app-dialog [(open)]="open" title="Espacios y salones de la sede" variant="wide">
      <div class="stack">
        <div class="spaces-list">
          @for (sp of spaces(); track sp.id) {
            <div class="space-row">
              <div class="space-row__main">
                <span class="space-swatch" [attr.data-token]="sp.colorToken" aria-hidden="true"></span>
                <div>
                  <strong>{{ sp.name }}</strong>
                  <div class="cluster text-small text-muted">
                    @if (sp.capacity) {
                      <span>Aforo: {{ sp.capacity }}</span>
                    }
                    <span>{{ sp.isExclusive ? 'Uso exclusivo' : 'Uso compartido' }}</span>
                    @if (!sp.isActive) {
                      <span class="badge">Inactivo</span>
                    }
                  </div>
                </div>
              </div>
              <button type="button" class="btn btn--secondary btn--sm" (click)="startEdit(sp)">
                Editar
              </button>
            </div>
          }
        </div>

        <form id="space-form" class="space-form-card stack" [formGroup]="form" (ngSubmit)="submit()" novalidate>
          <div class="cluster">
            <strong>{{ editingId() ? 'Editar espacio' : 'Nuevo espacio' }}</strong>
            @if (editingId()) {
              <button type="button" class="btn btn--ghost btn--sm" (click)="resetCreate()">
                Nuevo espacio en blanco
              </button>
            }
          </div>

          <div class="form-grid">
            <div class="field">
              <label for="sp-name">Nombre del espacio *</label>
              <input
                id="sp-name"
                class="input"
                type="text"
                maxlength="120"
                formControlName="name"
                placeholder="Ej. Templo Principal / Salón Infantil"
              />
            </div>

            <div class="field">
              <label for="sp-capacity">Capacidad aproximada</label>
              <input id="sp-capacity" class="input" type="number" min="1" formControlName="capacity" placeholder="Ej. 200" />
            </div>
          </div>

          <div class="form-grid">
            <div class="field">
              <label for="sp-color">Color identificador</label>
              <app-searchable-select selectId="sp-color" [options]="colorOptions" formControlName="colorToken" />
            </div>

            <div class="stack">
              <label class="checkbox" for="sp-exclusive">
                <input id="sp-exclusive" type="checkbox" formControlName="isExclusive" />
                <span>Espacio exclusivo (genera advertencia si dos directivas lo piden simultáneamente)</span>
              </label>
              @if (editingId()) {
                <label class="checkbox" for="sp-active">
                  <input id="sp-active" type="checkbox" formControlName="isActive" />
                  <span>Espacio activo</span>
                </label>
              }
            </div>
          </div>

          @if (error()) {
            <div class="alert alert--danger" role="alert">{{ error() }}</div>
          }

          <div class="cluster">
            <button type="submit" class="btn btn--primary btn--sm" [disabled]="pending()">
              {{ pending() ? 'Guardando…' : editingId() ? 'Actualizar espacio' : 'Agregar espacio' }}
            </button>
          </div>
        </form>
      </div>

      <div dialog-footer>
        <button type="button" class="btn btn--secondary" (click)="open.set(false)">Cerrar</button>
      </div>
    </app-dialog>
  `,
})
export class SpacesDialogComponent {
  private readonly repository = inject(PlanningRepository);
  private readonly fb = inject(NonNullableFormBuilder);

  readonly open = model(false);
  readonly spaces = input.required<readonly CongregationSpace[]>();
  readonly saved = output<CongregationSpace>();

  protected readonly editingId = signal<number | null>(null);
  protected readonly pending = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly colorOptions: readonly SearchableSelectOption<string>[] = SPACE_COLOR_OPTIONS.map((o) => ({
    value: o.value,
    label: o.label,
  }));

  protected readonly form = this.fb.group({
    name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(120)]],
    capacity: [null as number | null],
    colorToken: ['blue'],
    isExclusive: [true],
    isActive: [true],
  });

  constructor() {
    effect(() => {
      if (!this.open()) {
        return;
      }
      untracked(() => this.resetCreate());
    });
  }

  protected resetCreate(): void {
    this.editingId.set(null);
    this.error.set(null);
    this.form.reset({
      name: '',
      capacity: null,
      colorToken: 'blue',
      isExclusive: true,
      isActive: true,
    });
  }

  protected startEdit(space: CongregationSpace): void {
    this.editingId.set(space.id);
    this.error.set(null);
    this.form.reset({
      name: space.name,
      capacity: space.capacity,
      colorToken: space.colorToken,
      isExclusive: space.isExclusive,
      isActive: space.isActive,
    });
  }

  protected async submit(): Promise<void> {
    if (this.form.controls.name.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const v = this.form.getRawValue();
    const capacityVal = v.capacity !== null && Number(v.capacity) > 0 ? Number(v.capacity) : null;
    const id = this.editingId();

    this.pending.set(true);
    this.error.set(null);
    try {
      const space = id
        ? await firstValueFrom(
            this.repository.updateSpace(id, {
              name: v.name.trim(),
              capacity: capacityVal,
              colorToken: v.colorToken,
              isExclusive: v.isExclusive,
              isActive: v.isActive,
            }),
          )
        : await firstValueFrom(
            this.repository.createSpace({
              name: v.name.trim(),
              capacity: capacityVal,
              colorToken: v.colorToken,
              isExclusive: v.isExclusive,
              isActive: true,
            }),
          );
      this.saved.emit(space);
      this.resetCreate();
    } catch (err) {
      this.error.set(userMessage(err));
    } finally {
      this.pending.set(false);
    }
  }
}
