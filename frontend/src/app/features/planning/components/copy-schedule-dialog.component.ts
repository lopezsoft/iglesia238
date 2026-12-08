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
import { firstValueFrom } from 'rxjs';
import { userMessage } from '../../../core/errors/domain-error';
import { DialogComponent } from '../../../shared/ui/dialog.component';
import { SearchableSelectComponent, SearchableSelectOption } from '../../../shared/ui/searchable-select.component';
import { CopyScheduleResult } from '../data/planning.models';
import { PlanningRepository } from '../data/planning.repository';

/** Clone confirmed/tentative activities from a previous year into the selected annual schedule. */
@Component({
  selector: 'app-copy-schedule-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DialogComponent, SearchableSelectComponent],
  template: `
    <app-dialog [(open)]="open" [title]="'Copiar cronograma base hacia ' + targetYear()" variant="modal">
      <div class="stack">
        <p class="text-small text-muted">
          Se copiarán las actividades activas del año origen trasladando sus fechas a la vigencia {{ targetYear() }}.
          Las actividades que ya existan en {{ targetYear() }} se omiten automáticamente sin duplicar registros.
        </p>

        <div class="field">
          <label for="copy-source-year">Año origen *</label>
          <app-searchable-select
            selectId="copy-source-year"
            [options]="sourceYearOptions()"
            [value]="sourceYear()"
            (valueChange)="sourceYear.set($event)"
          />
        </div>

        @if (result(); as res) {
          <div class="alert alert--success" role="status">
            Copiado desde {{ res.sourceYear }} a {{ res.targetYear }}:
            {{ res.createdCount }} actividad(es) creada(s) y {{ res.skippedCount }} omitida(s).
          </div>
        }

        @if (error()) {
          <div class="alert alert--danger" role="alert">{{ error() }}</div>
        }
      </div>

      <div dialog-footer>
        <button type="button" class="btn btn--secondary" (click)="open.set(false)">Cerrar</button>
        <button
          type="button"
          class="btn btn--primary"
          [disabled]="pending() || !sourceYear() || sourceYear() === targetYear()"
          (click)="copyNow()"
        >
          {{ pending() ? 'Copiando…' : 'Copiar cronograma' }}
        </button>
      </div>
    </app-dialog>
  `,
})
export class CopyScheduleDialogComponent {
  private readonly repository = inject(PlanningRepository);

  readonly open = model(false);
  readonly targetYear = input.required<number>();
  readonly availableYears = input<readonly number[]>([]);
  readonly copied = output<CopyScheduleResult>();

  protected readonly sourceYear = signal<number>(new Date().getFullYear() - 1);
  protected readonly pending = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly result = signal<CopyScheduleResult | null>(null);

  protected readonly sourceYearOptions = computed<SearchableSelectOption<number>[]>(() => {
    const years = new Set(this.availableYears());
    years.add(this.targetYear() - 1);
    years.add(this.targetYear() - 2);
    years.delete(this.targetYear());
    return [...years]
      .sort((a, b) => b - a)
      .map((y) => ({ value: y, label: `Vigencia ${y}` }));
  });

  constructor() {
    effect(() => {
      if (!this.open()) {
        return;
      }
      const fallback = this.sourceYearOptions()[0]?.value ?? this.targetYear() - 1;
      untracked(() => {
        this.sourceYear.set(fallback);
        this.pending.set(false);
        this.error.set(null);
        this.result.set(null);
      });
    });
  }

  protected async copyNow(): Promise<void> {
    const src = this.sourceYear();
    const target = this.targetYear();
    if (!src || src === target) {
      return;
    }

    this.pending.set(true);
    this.error.set(null);
    try {
      const res = await firstValueFrom(this.repository.copySchedule(src, target));
      this.result.set(res);
      this.copied.emit(res);
    } catch (err) {
      this.error.set(userMessage(err));
    } finally {
      this.pending.set(false);
    }
  }
}
