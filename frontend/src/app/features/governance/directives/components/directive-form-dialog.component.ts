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
  DIRECTIVE_KIND_LABELS,
  DirectiveDetail,
  DirectiveFundMode,
  DirectiveFundOption,
  DirectiveKind,
} from '../data/directives.models';
import { DirectivesRepository } from '../data/directives.repository';

const KINDS: readonly DirectiveKind[] = ['LOCAL_BOARD', 'COMMITTEE', 'MINISTRY'];

/** Create or edit a local directive/committee with automatic local accounting fund linking. */
@Component({
  selector: 'app-directive-form-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DialogComponent, ReactiveFormsModule, SearchableSelectComponent],
  styles: `
    @use 'tokens' as *;

    .form-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(12.5rem, 1fr));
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
    <app-dialog [(open)]="open" [title]="directive() ? 'Editar directiva o comité' : 'Nueva directiva / comité'" variant="wide">
      <form id="directive-form" class="stack" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <div class="form-grid">
          <div class="field">
            <label for="dir-kind">Tipo *</label>
            <app-searchable-select selectId="dir-kind" [options]="kinds" formControlName="kind" />
          </div>

          <div class="field">
            <label for="dir-name">Nombre *</label>
            <input
              id="dir-name"
              class="input"
              type="text"
              formControlName="name"
              maxlength="120"
              placeholder="Ej. Comité de Caballeros"
              autofocus
            />
            @if (form.controls.name.touched && form.controls.name.invalid) {
              <span class="field__error">Escribe un nombre entre 2 y 120 caracteres.</span>
            }
          </div>
        </div>

        <div class="field">
          <label for="dir-description">Descripción o propósito</label>
          <textarea
            id="dir-description"
            class="textarea"
            rows="2"
            maxlength="500"
            formControlName="description"
            placeholder="Alcance pastoral o administrativo del cuerpo directivo"
          ></textarea>
        </div>

        @if (!directive()) {
          <div class="section-box">
            <span class="section-box__title">Fondo contable local asociado</span>
            <div class="field">
              <label for="dir-fund-mode">Vinculación contable</label>
              <app-searchable-select
                selectId="dir-fund-mode"
                [options]="fundModeOptions"
                formControlName="fundMode"
              />
              <span class="field__hint">
                Con un fondo local vinculado podrás asignar saldos iniciales, presupuesto por comité y registrar comprobantes propios.
              </span>
            </div>

            @if (fundMode() === 'CREATE_LOCAL') {
              <div class="form-grid">
                <div class="field">
                  <label for="dir-fund-name">Nombre del fondo contable (opcional)</label>
                  <input
                    id="dir-fund-name"
                    class="input"
                    type="text"
                    formControlName="fundName"
                    maxlength="120"
                    placeholder="Si se deja vacío usa el nombre de la directiva"
                  />
                </div>
                <div class="field">
                  <label for="dir-opening-balance">Saldo inicial {{ currentYear }} (COP)</label>
                  <input
                    id="dir-opening-balance"
                    class="input"
                    type="number"
                    inputmode="decimal"
                    min="0"
                    step="0.01"
                    formControlName="openingBalance"
                  />
                  @if (form.controls.openingBalance.touched && form.controls.openingBalance.invalid) {
                    <span class="field__error">El saldo inicial debe ser mayor o igual a cero.</span>
                  }
                </div>
              </div>
            }

            @if (fundMode() === 'LINK_EXISTING') {
              <div class="field">
                <label for="dir-fund-id">Fondo disponible *</label>
                <app-searchable-select
                  selectId="dir-fund-id"
                  [options]="availableFundOptions()"
                  formControlName="fundId"
                />
                @if (availableFunds().length === 0) {
                  <span class="field__hint">No se encontraron fondos libres; usa "Crear y vincular fondo contable local automáticamente".</span>
                }
              </div>
            }
          </div>

          <div class="section-box">
            <span class="section-box__title">Vigencia inicial</span>
            <div class="form-grid">
              <div class="field">
                <label for="dir-term-label">Etiqueta de vigencia</label>
                <input
                  id="dir-term-label"
                  class="input"
                  type="text"
                  formControlName="termLabel"
                  maxlength="100"
                  placeholder="Ej. Vigencia 2026"
                />
              </div>
              <div class="field">
                <label for="dir-term-start">Fecha de inicio</label>
                <input id="dir-term-start" class="input" type="date" formControlName="termStartedOn" />
              </div>
              <div class="field">
                <label for="dir-election-date">Fecha de elección</label>
                <input id="dir-election-date" class="input" type="date" formControlName="electionDate" />
              </div>
              <div class="field">
                <label for="dir-acta">Acta / soporte de elección</label>
                <input
                  id="dir-acta"
                  class="input"
                  type="text"
                  formControlName="actaReference"
                  maxlength="120"
                  placeholder="Ej. Acta N° 04-2026"
                />
              </div>
            </div>
          </div>
        } @else {
          <div class="section-box">
            <span class="section-box__title">Estado y fondo vinculado</span>
            <div class="form-grid">
              <div class="field">
                <label for="dir-edit-fund">Fondo contable vinculado</label>
                <app-searchable-select
                  selectId="dir-edit-fund"
                  [options]="editableFundOptions()"
                  formControlName="fundId"
                />
              </div>
            </div>

            <label class="checkbox" for="dir-sync-fund">
              <input id="dir-sync-fund" type="checkbox" formControlName="syncFundName" />
              <span>Renombrar también el fondo vinculado con el nuevo nombre de la directiva</span>
            </label>

            <label class="checkbox" for="dir-active">
              <input id="dir-active" type="checkbox" formControlName="isActive" />
              <span>Directiva activa</span>
            </label>
          </div>
        }

        @if (error()) {
          <div class="alert alert--danger" role="alert">{{ error() }}</div>
        }
      </form>

      <div dialog-footer>
        <button type="button" class="btn btn--secondary" (click)="open.set(false)">Cancelar</button>
        <button type="submit" form="directive-form" class="btn btn--primary" [disabled]="pending()">
          {{ pending() ? 'Guardando…' : directive() ? 'Guardar cambios' : 'Crear directiva' }}
        </button>
      </div>
    </app-dialog>
  `,
})
export class DirectiveFormDialogComponent {
  private readonly repository = inject(DirectivesRepository);
  private readonly fb = inject(NonNullableFormBuilder);

  readonly open = model(false);
  readonly directive = input<DirectiveDetail | null>(null);
  readonly funds = input<readonly DirectiveFundOption[]>([]);
  readonly saved = output<DirectiveDetail>();

  protected readonly currentYear = new Date().getFullYear();
  protected readonly pending = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly fundMode = signal<DirectiveFundMode>('CREATE_LOCAL');
  protected readonly kinds: readonly SearchableSelectOption<DirectiveKind>[] = KINDS.map((value) => ({
    value,
    label: DIRECTIVE_KIND_LABELS[value],
  }));
  protected readonly fundModeOptions: readonly SearchableSelectOption<DirectiveFundMode>[] = [
    { value: 'CREATE_LOCAL', label: 'Crear y vincular fondo contable local automáticamente' },
    { value: 'LINK_EXISTING', label: 'Vincular con un fondo existente' },
    { value: 'NONE', label: 'Sin fondo contable por ahora' },
  ];

  protected readonly availableFunds = computed(() =>
    this.funds().filter((f) => f.directiveId === null),
  );
  protected readonly availableFundOptions = computed<readonly SearchableSelectOption<number | null>[]>(() => [
    { value: null, label: 'Selecciona un fondo' },
    ...this.availableFunds().map((f) => ({
      value: f.id,
      label: `${f.name}${f.congregationId ? ' (Sede local)' : ' (Denominación)'}`,
    })),
  ]);

  protected readonly editableFunds = computed(() => {
    const currentFundId = this.directive()?.fundId ?? null;
    return this.funds().filter((f) => f.directiveId === null || f.id === currentFundId);
  });
  protected readonly editableFundOptions = computed<readonly SearchableSelectOption<number | null>[]>(() => [
    { value: null, label: 'Sin fondo vinculado' },
    ...this.editableFunds().map((f) => ({ value: f.id, label: f.name })),
  ]);

  protected readonly form = this.fb.group({
    kind: ['COMMITTEE' as DirectiveKind, [Validators.required]],
    name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(120)]],
    description: ['', [Validators.maxLength(500)]],
    isActive: [true],
    fundMode: ['CREATE_LOCAL' as DirectiveFundMode],
    fundId: this.fb.control<number | null>(null),
    fundName: ['', [Validators.maxLength(120)]],
    openingBalance: [0, [Validators.min(0)]],
    termLabel: [`Vigencia ${new Date().getFullYear()}`, [Validators.maxLength(100)]],
    termStartedOn: [`${new Date().getFullYear()}-01-01`],
    electionDate: [''],
    actaReference: ['', [Validators.maxLength(120)]],
    syncFundName: [false],
  });

  constructor() {
    this.form.controls.fundMode.valueChanges.subscribe((mode) => {
      this.fundMode.set(mode);
    });

    effect(() => {
      if (!this.open()) {
        return;
      }
      const current = untracked(() => this.directive());
      this.error.set(null);
      if (current) {
        this.form.reset({
          kind: current.kind,
          name: current.name,
          description: current.description ?? '',
          isActive: current.isActive,
          fundMode: current.fundId ? 'LINK_EXISTING' : 'NONE',
          fundId: current.fundId,
          fundName: '',
          openingBalance: current.fundCurrentBalance ?? 0,
          termLabel: '',
          termStartedOn: '',
          electionDate: '',
          actaReference: '',
          syncFundName: false,
        });
      } else {
        this.fundMode.set('CREATE_LOCAL');
        this.form.reset({
          kind: 'COMMITTEE',
          name: '',
          description: '',
          isActive: true,
          fundMode: 'CREATE_LOCAL',
          fundId: null,
          fundName: '',
          openingBalance: 0,
          termLabel: `Vigencia ${this.currentYear}`,
          termStartedOn: `${this.currentYear}-01-01`,
          electionDate: '',
          actaReference: '',
          syncFundName: false,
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
    if (!this.directive() && v.fundMode === 'LINK_EXISTING' && !v.fundId) {
      this.error.set('Selecciona el fondo contable que deseas vincular.');
      return;
    }

    this.pending.set(true);
    this.error.set(null);
    const current = this.directive();

    try {
      const saved = current
        ? await firstValueFrom(
            this.repository.updateDirective(current.id, {
              kind: v.kind,
              name: v.name.trim(),
              description: nullable(v.description),
              isActive: v.isActive,
              fundId: v.fundId,
              syncFundName: v.syncFundName,
            }),
          )
        : await firstValueFrom(
            this.repository.createDirective({
              kind: v.kind,
              name: v.name.trim(),
              description: nullable(v.description),
              isActive: true,
              fundMode: v.fundMode,
              fundId: v.fundMode === 'LINK_EXISTING' ? v.fundId : null,
              fundName: v.fundMode === 'CREATE_LOCAL' ? nullable(v.fundName) : null,
              openingBalance: v.fundMode === 'CREATE_LOCAL' ? Number(v.openingBalance ?? 0) : null,
              termLabel: nullable(v.termLabel),
              termStartedOn: nullable(v.termStartedOn),
              electionDate: nullable(v.electionDate),
              actaReference: nullable(v.actaReference),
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

function nullable(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}
