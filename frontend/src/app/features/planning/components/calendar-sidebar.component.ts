import { ChangeDetectionStrategy, Component, computed, input, model, output } from '@angular/core';
import { CustomTooltipDirective } from '../../../shared/ui/custom-tooltip.directive';
import { IconComponent } from '../../../shared/ui/icon.component';
import { directiveToneIndex } from '../data/calendar-grid.helper';
import { DirectiveRef, PlanningOverview } from '../data/planning.models';

@Component({
  selector: 'app-calendar-sidebar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CustomTooltipDirective, IconComponent],
  styleUrl: './calendar-sidebar.component.scss',
  template: `
    <aside class="cal-sidebar card" aria-label="Filtros del cronograma anual">
      @if (canManage() && congregationScoped() && !isClosed()) {
        <div class="cal-sidebar__actions">
          <button type="button" class="btn btn--primary btn--block" (click)="newEvent.emit()">
            <app-icon name="plus" [size]="16" />
            Programar actividad
          </button>
          <button type="button" class="btn btn--secondary btn--block btn--sm" (click)="loadPlan.emit()">
            <app-icon name="upload" [size]="15" />
            Cargar plan de directiva
          </button>
        </div>
      }

      <div class="cal-sidebar__year">
        <button
          type="button"
          class="btn btn--ghost btn--icon btn--sm"
          appCustomTooltip="Año anterior"
          aria-label="Año anterior"
          (click)="yearChange.emit(year() - 1)"
        >
          <app-icon name="chevron-left" [size]="16" />
        </button>
        <span class="cal-sidebar__year-label">Vigencia {{ year() }}</span>
        <button
          type="button"
          class="btn btn--ghost btn--icon btn--sm"
          appCustomTooltip="Año siguiente"
          aria-label="Año siguiente"
          (click)="yearChange.emit(year() + 1)"
        >
          <app-icon name="chevron-right" [size]="16" />
        </button>
      </div>

      <section class="cal-sidebar__section">
        <header class="cal-sidebar__heading">
          <span>Directivas / Capas</span>
          <div class="cal-sidebar__quick-links">
            <button type="button" class="link-btn" (click)="selectAll()">Todas</button>
            <span>·</span>
            <button type="button" class="link-btn" (click)="selectNone()">Ninguna</button>
          </div>
        </header>

        <ul class="cal-sidebar__list">
          @for (dir of orderedDirectives(); track dir.id; let idx = $index) {
            <li>
              <label class="cal-layer" [attr.data-tone]="toneOf(dir.id)">
                <input
                  type="checkbox"
                  [checked]="selectedSet().has(dir.id)"
                  (change)="toggleDirective(dir.id)"
                />
                <span class="cal-layer__dot" aria-hidden="true"></span>
                <span class="cal-layer__name">{{ dir.name }}</span>
                <span class="cal-layer__count">{{ countByDirective().get(dir.id) ?? 0 }}</span>
              </label>
            </li>
          } @empty {
            <li class="text-muted cal-sidebar__empty">Sin directivas activas en la sede.</li>
          }
        </ul>
      </section>

      <section class="cal-sidebar__section cal-sidebar__section--divider">
        <label class="cal-toggle">
          <input
            type="checkbox"
            [checked]="showProposed()"
            (change)="showProposed.set(!showProposed())"
          />
          <span>Ver propuestas aún pendientes de Junta ({{ overview()?.proposedItems?.length ?? 0 }})</span>
        </label>
        <p class="cal-sidebar__hint">
          Las propuestas pendientes se muestran con borde punteado hasta su aprobación.
        </p>
      </section>

      @if (overview(); as data) {
        <section class="cal-sidebar__stats">
          <div class="cal-stat">
            <span>Eventos activos</span>
            <strong>{{ data.kpis.activeEvents }}</strong>
          </div>
          <div class="cal-stat">
            <span>Con simultaneidad</span>
            <strong>{{ data.kpis.simultaneousWarningEvents }}</strong>
          </div>
          <div class="cal-stat">
            <span>Planes en Junta</span>
            <strong>{{ data.kpis.workPlansPendingReview }}</strong>
          </div>
          <div class="cal-stat">
            <span>Aprobados sin fecha</span>
            <strong>{{ data.kpis.approvedUnscheduledItems }}</strong>
          </div>
        </section>
      }
    </aside>
  `,
})
export class CalendarSidebarComponent {
  readonly year = input.required<number>();
  readonly overview = input<PlanningOverview | null>(null);
  readonly orderedDirectiveIds = input.required<readonly number[]>();
  readonly selectedDirectiveIds = model.required<readonly number[]>();
  readonly showProposed = model.required<boolean>();
  readonly canManage = input(false);
  readonly congregationScoped = input(false);

  readonly yearChange = output<number>();
  readonly newEvent = output<void>();
  readonly loadPlan = output<void>();

  protected readonly isClosed = computed(() => this.overview()?.schedule.status === 'CLOSED');
  protected readonly orderedDirectives = computed<readonly DirectiveRef[]>(
    () => this.overview()?.directives ?? [],
  );
  protected readonly selectedSet = computed(() => new Set(this.selectedDirectiveIds()));

  protected readonly countByDirective = computed(() => {
    const map = new Map<number, number>();
    for (const event of this.overview()?.events ?? []) {
      if (event.status === 'CANCELLED') {
        continue;
      }
      map.set(event.directiveId, (map.get(event.directiveId) ?? 0) + 1);
    }
    return map;
  });

  protected toneOf(directiveId: number): number {
    return directiveToneIndex(directiveId, this.orderedDirectiveIds());
  }

  protected toggleDirective(id: number): void {
    const next = new Set(this.selectedDirectiveIds());
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    this.selectedDirectiveIds.set([...next]);
  }

  protected selectAll(): void {
    this.selectedDirectiveIds.set(this.orderedDirectives().map((d) => d.id));
  }

  protected selectNone(): void {
    this.selectedDirectiveIds.set([]);
  }
}
