import { ChangeDetectionStrategy, Component, computed, input, model, output } from '@angular/core';
import { DialogComponent } from '../../../shared/ui/dialog.component';
import { EmptyStateComponent } from '../../../shared/ui/feedback.components';
import { IconComponent } from '../../../shared/ui/icon.component';
import {
  CalendarEntry,
  entriesForDay,
  formatEntryTimeLabel,
  formatLongDateEs,
} from '../data/calendar-grid.helper';

@Component({
  selector: 'app-day-events-drawer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DialogComponent, EmptyStateComponent, IconComponent],
  styleUrl: './day-events-drawer.component.scss',
  template: `
    <app-dialog [(open)]="open" [title]="drawerTitle()" variant="drawer">
      @if (dayEntries().length === 0) {
        <app-empty-state
          icon="calendar"
          title="Sin actividades programadas"
          description="Este día se encuentra libre en el filtro actual."
        />
      } @else {
        <ul class="day-drawer__list">
          @for (entry of dayEntries(); track entry.key) {
            <li>
              <button
                type="button"
                class="day-drawer__item"
                [attr.data-tone]="entry.toneIndex"
                [class.day-drawer__item--proposed]="entry.isProposed"
                (click)="entrySelected.emit(entry)"
              >
                <div class="day-drawer__meta">
                  <span class="day-drawer__dir">{{ entry.directiveName }}</span>
                  <span class="day-drawer__time">{{ timeLabel(entry) }}</span>
                </div>
                <div class="day-drawer__title">{{ entry.title }}</div>
                <div class="day-drawer__foot">
                  <span>{{ entry.spaceName ?? entry.externalLocation ?? 'Sin lugar asignado' }}</span>
                  @if (entry.hasWarnings) {
                    <span class="badge badge--warning">Simultáneo</span>
                  }
                  @if (entry.isProposed) {
                    <span class="badge badge--info">Pendiente Junta</span>
                  }
                </div>
              </button>
            </li>
          }
        </ul>
      }

      <div dialog-footer class="cluster">
        <button type="button" class="btn btn--secondary" (click)="open.set(false)">Cerrar</button>
        @if (canManage() && selectedDate() && !isClosed()) {
          <button
            type="button"
            class="btn btn--primary"
            (click)="quickCreate.emit(selectedDate()!)"
          >
            <app-icon name="plus" [size]="16" />
            Programar en este día
          </button>
        }
      </div>
    </app-dialog>
  `,
})
export class DayEventsDrawerComponent {
  readonly open = model(false);
  readonly selectedDate = input<string | null>(null);
  readonly entries = input.required<readonly CalendarEntry[]>();
  readonly canManage = input(false);
  readonly isClosed = input(false);

  readonly entrySelected = output<CalendarEntry>();
  readonly quickCreate = output<string>();

  protected readonly drawerTitle = computed(() => {
    const date = this.selectedDate();
    if (!date) {
      return 'Actividades del día';
    }
    return `${formatLongDateEs(date)} (${this.dayEntries().length})`;
  });

  protected readonly dayEntries = computed(() => {
    const date = this.selectedDate();
    return date ? entriesForDay(date, this.entries()) : [];
  });

  protected timeLabel(entry: CalendarEntry): string {
    return formatEntryTimeLabel(entry);
  }
}
