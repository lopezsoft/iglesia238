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
import { Subject, debounceTime, distinctUntilChanged, firstValueFrom, of, switchMap, catchError } from 'rxjs';
import { userMessage } from '../../../../core/errors/domain-error';
import { DialogComponent } from '../../../../shared/ui/dialog.component';
import {
  DirectiveMemberCandidate,
  DirectiveMemberRow,
  DirectiveRoleItem,
} from '../data/directives.models';
import { DirectivesRepository } from '../data/directives.repository';

/** Assign a congregation member to an active directive term. */
@Component({
  selector: 'app-directive-member-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DialogComponent, ReactiveFormsModule],
  styles: `
    @use 'tokens' as *;

    .candidate-list {
      display: flex;
      flex-direction: column;
      gap: $space-1;
      max-height: 11rem;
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
      gap: $space-2;
      width: 100%;
      padding: $space-2 $space-3;
      border: 1px solid transparent;
      border-radius: $radius-xs;
      background: $color-surface;
      color: $color-ink;
      text-align: left;
      cursor: pointer;

      &:hover {
        border-color: $color-primary;
      }

      &--selected {
        border-color: $color-primary;
        background: $color-primary-soft;
      }
    }

    .form-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
      gap: $space-3;
    }
  `,
  template: `
    <app-dialog [(open)]="open" title="Agregar integrante a la vigencia">
      <form id="directive-member-form" class="stack" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <div class="field">
          <label for="member-search">Buscar miembro activo de la sede *</label>
          <input
            id="member-search"
            class="input"
            type="search"
            formControlName="search"
            placeholder="Nombre, apellido, código o documento…"
            autofocus
          />
          @if (searching()) {
            <span class="field__hint">Buscando miembros…</span>
          } @else if (candidates().length > 0) {
            <div class="candidate-list" role="listbox" aria-label="Resultados de miembros">
              @for (item of candidates(); track item.memberId) {
                <button
                  type="button"
                  class="candidate-item"
                  [class.candidate-item--selected]="selectedCandidate()?.memberId === item.memberId"
                  (click)="pickCandidate(item)"
                >
                  <span>
                    <strong>{{ item.fullName }}</strong>
                    @if (item.memberCode) {
                      <span class="text-muted text-small"> · {{ item.memberCode }}</span>
                    }
                  </span>
                  @if (item.maskedDocument) {
                    <span class="text-muted text-small">{{ item.maskedDocument }}</span>
                  }
                </button>
              }
            </div>
          } @else if (searchTouched()) {
            <span class="field__hint">Sin coincidencias activas en la sede para esa búsqueda.</span>
          }

          @if (selectedCandidate(); as chosen) {
            <span class="field__hint">
              Seleccionado: <strong>{{ chosen.fullName }}</strong>
            </span>
          }
        </div>

        <div class="field">
          <label for="member-role">Cargo en la directiva *</label>
          <select id="member-role" class="select" formControlName="roleId">
            <option [ngValue]="0">Selecciona un cargo</option>
            @for (role of activeRoles(); track role.id) {
              <option [ngValue]="role.id">
                {{ role.name }}{{ role.isExclusive ? ' (Exclusivo)' : ' (Múltiple)' }}
              </option>
            }
          </select>
          @if (form.controls.roleId.touched && form.controls.roleId.value < 1) {
            <span class="field__error">Selecciona un cargo válido.</span>
          }
        </div>

        <div class="form-grid">
          <div class="field">
            <label for="member-started">Fecha de inicio *</label>
            <input id="member-started" class="input" type="date" formControlName="startedOn" />
          </div>
          <div class="field">
            <label for="member-status">Condición *</label>
            <select id="member-status" class="select" formControlName="status">
              <option value="ACTIVE">Vigente (titular)</option>
              <option value="INTERIM">Encargado / Interino</option>
            </select>
          </div>
        </div>

        <div class="field">
          <label for="member-reason">Nota o referencia (opcional)</label>
          <input
            id="member-reason"
            class="input"
            type="text"
            maxlength="255"
            formControlName="changeReason"
            placeholder="Ej. Elegido en asamblea local"
          />
        </div>

        @if (error()) {
          <div class="alert alert--danger" role="alert">{{ error() }}</div>
        }
      </form>

      <div dialog-footer>
        <button type="button" class="btn btn--secondary" (click)="open.set(false)">Cancelar</button>
        <button type="submit" form="directive-member-form" class="btn btn--primary" [disabled]="pending()">
          {{ pending() ? 'Asignando…' : 'Asignar integrante' }}
        </button>
      </div>
    </app-dialog>
  `,
})
export class DirectiveMemberDialogComponent {
  private readonly repository = inject(DirectivesRepository);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly destroyRef = inject(DestroyRef);
  private readonly search$ = new Subject<string>();

  readonly open = model(false);
  readonly directiveId = input.required<number>();
  readonly termId = input.required<number>();
  readonly roles = input<readonly DirectiveRoleItem[]>([]);
  readonly assigned = output<DirectiveMemberRow>();

  protected readonly pending = signal(false);
  protected readonly searching = signal(false);
  protected readonly searchTouched = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly candidates = signal<readonly DirectiveMemberCandidate[]>([]);
  protected readonly selectedCandidate = signal<DirectiveMemberCandidate | null>(null);

  protected readonly form = this.fb.group({
    search: [''],
    roleId: [0, [Validators.min(1)]],
    startedOn: [new Date().toISOString().slice(0, 10), [Validators.required]],
    status: ['ACTIVE' as 'ACTIVE' | 'INTERIM', [Validators.required]],
    changeReason: ['', [Validators.maxLength(255)]],
  });

  protected activeRoles(): readonly DirectiveRoleItem[] {
    return this.roles().filter((role) => role.isActive);
  }

  constructor() {
    this.search$
      .pipe(
        debounceTime(250),
        distinctUntilChanged(),
        switchMap((term) => {
          const clean = term.trim();
          if (clean.length === 0) {
            this.searching.set(false);
            return of([] as DirectiveMemberCandidate[]);
          }
          this.searching.set(true);
          this.searchTouched.set(true);
          return this.repository.searchMemberCandidates(clean, 10).pipe(
            catchError(() => of([] as DirectiveMemberCandidate[])),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((rows) => {
        this.searching.set(false);
        this.candidates.set(rows);
      });

    this.form.controls.search.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((term) => {
      this.search$.next(term);
    });

    effect(() => {
      if (!this.open()) {
        return;
      }
      const roles = untracked(() => this.activeRoles());
      this.error.set(null);
      this.selectedCandidate.set(null);
      this.candidates.set([]);
      this.searchTouched.set(false);
      this.form.reset({
        search: '',
        roleId: roles[0]?.id ?? 0,
        startedOn: new Date().toISOString().slice(0, 10),
        status: 'ACTIVE',
        changeReason: '',
      });
      this.searching.set(true);
      this.repository
        .searchMemberCandidates('', 10)
        .pipe(catchError(() => of([] as DirectiveMemberCandidate[])))
        .subscribe((rows) => {
          this.searching.set(false);
          this.candidates.set(rows);
        });
    });
  }

  protected pickCandidate(candidate: DirectiveMemberCandidate): void {
    this.selectedCandidate.set(candidate);
  }

  protected async submit(): Promise<void> {
    if (!this.selectedCandidate()) {
      this.error.set('Selecciona un miembro de la lista.');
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
      const row = await firstValueFrom(
        this.repository.assignMember(this.directiveId(), this.termId(), {
          memberId: this.selectedCandidate()!.memberId,
          roleId: Number(v.roleId),
          startedOn: v.startedOn,
          status: v.status,
          changeReason: v.changeReason.trim() || null,
        }),
      );
      this.assigned.emit(row);
      this.open.set(false);
    } catch (err) {
      this.error.set(userMessage(err));
    } finally {
      this.pending.set(false);
    }
  }
}
