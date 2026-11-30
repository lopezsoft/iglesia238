import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Subject, catchError, debounceTime, distinctUntilChanged, firstValueFrom, of, switchMap } from 'rxjs';
import { userMessage } from '../../../../core/errors/domain-error';
import { DialogComponent } from '../../../../shared/ui/dialog.component';
import { SearchableSelectComponent, SearchableSelectOption } from '../../../../shared/ui/searchable-select.component';
import { DirectiveMemberCandidate, DirectiveMemberRow } from '../data/directives.models';
import { DirectivesRepository } from '../data/directives.repository';

/** Replace an active directive member atomically preserving historical traceability. */
@Component({
  selector: 'app-replace-directive-member-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DialogComponent, ReactiveFormsModule, SearchableSelectComponent],
  styles: `
    @use 'tokens' as *;

    .outgoing-summary {
      padding: $space-3;
      background: $color-surface-2;
      border: 1px solid $color-border;
      border-radius: $radius-control;
      font-size: $font-size-sm;
    }

    .candidate-list {
      display: flex;
      flex-direction: column;
      gap: $space-1;
      max-height: 10rem;
      overflow-y: auto;
      padding: $space-2;
      background: $color-surface-2;
      border: 1px solid $color-border;
      border-radius: $radius-control;
    }

    .candidate-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      width: 100%;
      padding: $space-2 $space-3;
      border: 1px solid transparent;
      border-radius: $radius-xs;
      background: $color-surface;
      color: $color-ink;
      text-align: left;
      cursor: pointer;

      &:hover,
      &--selected {
        border-color: $color-primary;
      }

      &--selected {
        background: $color-primary-soft;
      }
    }

    .form-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr));
      gap: $space-3;
    }
  `,
  template: `
    <app-dialog [(open)]="open" title="Reemplazar integrante de directiva">
      <form id="replace-member-form" class="stack" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        @if (assignment(); as current) {
          <div class="outgoing-summary">
            <div><strong>Cargo:</strong> {{ current.roleName }}</div>
            <div><strong>Titular saliente:</strong> {{ current.memberName }}</div>
          </div>
        }

        <div class="field">
          <label for="replace-search">Integrante entrante *</label>
          <input
            id="replace-search"
            class="input"
            type="search"
            formControlName="search"
            placeholder="Buscar miembro activo de la sede…"
            autofocus
          />
          @if (searching()) {
            <span class="field__hint">Buscando candidatos…</span>
          } @else if (candidates().length > 0) {
            <div class="candidate-list" role="listbox" aria-label="Candidatos para reemplazo">
              @for (item of candidates(); track item.memberId) {
                <button
                  type="button"
                  class="candidate-item"
                  [class.candidate-item--selected]="selectedCandidate()?.memberId === item.memberId"
                  (click)="selectedCandidate.set(item)"
                >
                  <span><strong>{{ item.fullName }}</strong></span>
                  @if (item.maskedDocument) {
                    <span class="text-muted text-small">{{ item.maskedDocument }}</span>
                  }
                </button>
              }
            </div>
          }
          @if (selectedCandidate(); as chosen) {
            <span class="field__hint">Entrante seleccionado: <strong>{{ chosen.fullName }}</strong></span>
          }
        </div>

        <div class="form-grid">
          <div class="field">
            <label for="replace-ended">Fecha de salida *</label>
            <input id="replace-ended" class="input" type="date" formControlName="endedOn" />
          </div>
          <div class="field">
            <label for="replace-started">Fecha de ingreso *</label>
            <input id="replace-started" class="input" type="date" formControlName="startedOn" />
          </div>
          <div class="field">
            <label for="replace-out-status">Motivo de cierre saliente</label>
            <app-searchable-select
              selectId="replace-out-status"
              [options]="outgoingStatusOptions"
              formControlName="outgoingStatus"
            />
          </div>
          <div class="field">
            <label for="replace-in-status">Condición del entrante</label>
            <app-searchable-select
              selectId="replace-in-status"
              [options]="incomingStatusOptions"
              formControlName="incomingStatus"
            />
          </div>
        </div>

        <div class="field">
          <label for="replace-reason">Motivo o acta del relevo *</label>
          <input
            id="replace-reason"
            class="input"
            type="text"
            maxlength="255"
            formControlName="changeReason"
            placeholder="Ej. Relevo aprobado por junta local (Acta 07)"
          />
          @if (form.controls.changeReason.touched && form.controls.changeReason.invalid) {
            <span class="field__error">Indica el motivo del relevo (máximo 255 caracteres).</span>
          }
        </div>

        @if (error()) {
          <div class="alert alert--danger" role="alert">{{ error() }}</div>
        }
      </form>

      <div dialog-footer>
        <button type="button" class="btn btn--secondary" (click)="open.set(false)">Cancelar</button>
        <button type="submit" form="replace-member-form" class="btn btn--primary" [disabled]="pending()">
          {{ pending() ? 'Registrando relevo…' : 'Confirmar reemplazo' }}
        </button>
      </div>
    </app-dialog>
  `,
})
export class ReplaceDirectiveMemberDialogComponent {
  private readonly repository = inject(DirectivesRepository);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly destroyRef = inject(DestroyRef);
  private readonly search$ = new Subject<string>();

  readonly open = model(false);
  readonly directiveId = input.required<number>();
  readonly assignment = input<DirectiveMemberRow | null>(null);
  readonly replaced = output<DirectiveMemberRow>();

  protected readonly pending = signal(false);
  protected readonly searching = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly candidates = signal<readonly DirectiveMemberCandidate[]>([]);
  protected readonly selectedCandidate = signal<DirectiveMemberCandidate | null>(null);
  protected readonly outgoingStatusOptions: readonly SearchableSelectOption<'REPLACED' | 'RESIGNED' | 'REMOVED'>[] = [
    { value: 'REPLACED', label: 'Reemplazado' },
    { value: 'RESIGNED', label: 'Renuncia' },
    { value: 'REMOVED', label: 'Retirado' },
  ];
  protected readonly incomingStatusOptions: readonly SearchableSelectOption<'ACTIVE' | 'INTERIM'>[] = [
    { value: 'ACTIVE', label: 'Titular' },
    { value: 'INTERIM', label: 'Encargado / Interino' },
  ];

  protected readonly form = this.fb.group({
    search: [''],
    endedOn: [new Date().toISOString().slice(0, 10), [Validators.required]],
    startedOn: [new Date().toISOString().slice(0, 10), [Validators.required]],
    outgoingStatus: ['REPLACED' as 'REPLACED' | 'RESIGNED' | 'REMOVED'],
    incomingStatus: ['ACTIVE' as 'ACTIVE' | 'INTERIM'],
    changeReason: ['', [Validators.required, Validators.maxLength(255)]],
  });

  constructor() {
    this.search$
      .pipe(
        debounceTime(250),
        distinctUntilChanged(),
        switchMap((term) => {
          this.searching.set(true);
          return this.repository.searchMemberCandidates(term.trim(), 10).pipe(
            catchError(() => of([] as DirectiveMemberCandidate[])),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((rows) => {
        this.searching.set(false);
        const currentMemberId = this.assignment()?.memberId;
        this.candidates.set(rows.filter((r) => r.memberId !== currentMemberId));
      });

    this.form.controls.search.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((term) => {
      this.search$.next(term);
    });

    effect(() => {
      if (!this.open()) {
        return;
      }
      const today = new Date().toISOString().slice(0, 10);
      const current = untracked(() => this.assignment());
      this.error.set(null);
      this.selectedCandidate.set(null);
      this.form.reset({
        search: '',
        endedOn: today,
        startedOn: today,
        outgoingStatus: 'REPLACED',
        incomingStatus: 'ACTIVE',
        changeReason: '',
      });
      this.searching.set(true);
      this.repository
        .searchMemberCandidates('', 10)
        .pipe(catchError(() => of([] as DirectiveMemberCandidate[])))
        .subscribe((rows) => {
          this.searching.set(false);
          this.candidates.set(rows.filter((r) => r.memberId !== current?.memberId));
        });
    });
  }

  protected async submit(): Promise<void> {
    const assignment = this.assignment();
    if (!assignment) {
      return;
    }
    if (!this.selectedCandidate()) {
      this.error.set('Selecciona el miembro entrante.');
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
      const created = await firstValueFrom(
        this.repository.replaceMember(this.directiveId(), assignment.id, {
          incomingMemberId: this.selectedCandidate()!.memberId,
          endedOn: v.endedOn,
          startedOn: v.startedOn,
          outgoingStatus: v.outgoingStatus,
          incomingStatus: v.incomingStatus,
          changeReason: v.changeReason.trim(),
        }),
      );
      this.replaced.emit(created);
      this.open.set(false);
    } catch (err) {
      this.error.set(userMessage(err));
    } finally {
      this.pending.set(false);
    }
  }
}
