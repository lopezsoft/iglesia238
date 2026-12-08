import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { CustomTooltipDirective } from '../../../shared/ui/custom-tooltip.directive';
import { IconComponent } from '../../../shared/ui/icon.component';
import {
  buildMonthWeekRows,
  CalendarEntry,
  formatEntryTimeLabel,
  WEEKDAY_FULL_LABELS,
} from '../data/calendar-grid.helper';

export interface DragDropMoveRequest {
  readonly entry: CalendarEntry;
  readonly targetDateIso: string;
}

@Component({
  selector: 'app-month-grid-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CustomTooltipDirective, IconComponent],
  styleUrl: './month-grid-view.component.scss',
  template: `
    <div class="month-board card" role="region" aria-label="Vista mensual del cronograma">
      <div class="month-board__weekdays" aria-hidden="true">
        @for (dayLabel of weekdayHeaders; track dayLabel) {
          <div class="month-board__weekday">{{ dayLabel }}</div>
        }
      </div>

      <div class="month-board__weeks">
        @for (week of weeks(); track $index) {
          <div class="month-week" [style.--lane-count]="week.laneCount">
            <!-- Day cells layer -->
            @for (cell of week.days; track cell.isoDate; let col = $index) {
              <div
                class="month-day"
                [class.month-day--outside]="!cell.inMonth"
                [class.month-day--today]="cell.isoDate === today()"
                [class.month-day--selected]="cell.isoDate === selectedDate()"
                [class.month-day--drag-over]="dragOverDate() === cell.isoDate"
                [style.grid-column]="col + 1"
                [style.grid-row]="'1 / ' + (week.laneCount + 3)"
                (click)="daySelected.emit(cell.isoDate)"
                (dblclick)="quickCreate.emit(cell.isoDate)"
                (dragover)="onDragOver($event, cell.isoDate)"
                (dragleave)="onDragLeave(cell.isoDate)"
                (drop)="onDrop($event, cell.isoDate)"
              >
                <div class="month-day__top">
                  <button
                    type="button"
                    class="month-day__num"
                    (click)="$event.stopPropagation(); daySelected.emit(cell.isoDate)"
                  >
                    {{ cell.dayOfMonth }}
                  </button>
                  @if (canManage() && cell.inMonth) {
                    <button
                      type="button"
                      class="month-day__add"
                      appCustomTooltip="Programar en este día"
                      [attr.aria-label]="'Programar en ' + cell.isoDate"
                      (click)="$event.stopPropagation(); quickCreate.emit(cell.isoDate)"
                    >
                      <app-icon name="plus" [size]="12" />
                    </button>
                  }
                </div>

                @if (week.hiddenCountByCol[col] > 0) {
                  <button
                    type="button"
                    class="month-day__more"
                    (click)="$event.stopPropagation(); daySelected.emit(cell.isoDate)"
                  >
                    +{{ week.hiddenCountByCol[col] }} más
                  </button>
                }
              </div>
            }

            <!-- Multi-day & single-day bars packed deterministically in horizontal lanes -->
            @for (bar of week.visibleBars; track bar.entry.key + '-' + bar.startCol) {
              <button
                type="button"
                class="month-bar"
                [attr.data-tone]="bar.entry.toneIndex"
                [class.month-bar--proposed]="bar.entry.isProposed"
                [class.month-bar--warning]="bar.entry.hasWarnings"
                [class.month-bar--cont-left]="!bar.isStart"
                [class.month-bar--cont-right]="!bar.isEnd"
                [style.grid-column]="(bar.startCol + 1) + ' / span ' + bar.span"
                [style.grid-row]="bar.lane + 2"
                [attr.draggable]="canManage() && !bar.entry.isProposed"
                [appCustomTooltip]="tooltipFor(bar.entry)"
                (dragstart)="onDragStart($event, bar.entry)"
                (click)="$event.stopPropagation(); entryClicked.emit(bar.entry)"
              >
                @if (bar.entry.hasWarnings) {
                  <span class="month-bar__warn" aria-hidden="true">!</span>
                }
                <span class="month-bar__time">
                  {{ bar.entry.isAllDay ? 'Todo el día' : formatStart(bar.entry.startMinute) }}
                </span>
                <span class="month-bar__title">
                  [{{ bar.entry.directiveName }}] {{ bar.entry.title }}
                </span>
              </button>
            }
          </div>
        }
      </div>
    </div>
  `,
})
export class MonthGridViewComponent {
  readonly year = input.required<number>();
  readonly monthIndex = input.required<number>();
  readonly today = input.required<string>();
  readonly selectedDate = input<string | null>(null);
  readonly entries = input.required<readonly CalendarEntry[]>();
  readonly canManage = input(false);

  readonly daySelected = output<string>();
  readonly quickCreate = output<string>();
  readonly entryClicked = output<CalendarEntry>();
  readonly entryMoved = output<DragDropMoveRequest>();

  protected readonly weekdayHeaders = WEEKDAY_FULL_LABELS;
  protected readonly weeks = computed(() =>
    buildMonthWeekRows(this.year(), this.monthIndex(), this.entries(), 4),
  );
  protected readonly dragOverDate = signal<string | null>(null);
  private draggingEntry: CalendarEntry | null = null;

  protected formatStart(minute: number | null): string {
    if (minute === null) {
      return '';
    }
    const hh = String(Math.floor(minute / 60)).padStart(2, '0');
    const mm = String(minute % 60).padStart(2, '0');
    return `${hh}:${mm}`;
  }

  protected tooltipFor(entry: CalendarEntry): string {
    const place = entry.spaceName ?? entry.externalLocation ?? 'Sin espacio';
    return `${formatEntryTimeLabel(entry)} · ${entry.directiveName} · ${entry.title} (${place})${entry.hasWarnings ? ' · Evento simultáneo confirmado' : ''}`;
  }

  protected onDragStart(event: DragEvent, entry: CalendarEntry): void {
    if (!this.canManage() || entry.isProposed) {
      return;
    }
    this.draggingEntry = entry;
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', String(entry.eventId ?? ''));
    }
  }

  protected onDragOver(event: DragEvent, targetDateIso: string): void {
    if (!this.canManage() || !this.draggingEntry) {
      return;
    }
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'move';
    }
    if (this.dragOverDate() !== targetDateIso) {
      this.dragOverDate.set(targetDateIso);
    }
  }

  protected onDragLeave(dateIso: string): void {
    if (this.dragOverDate() === dateIso) {
      this.dragOverDate.set(null);
    }
  }

  protected onDrop(event: DragEvent, targetDateIso: string): void {
    event.preventDefault();
    this.dragOverDate.set(null);
    const dragged = this.draggingEntry;
    this.draggingEntry = null;
    if (!dragged || dragged.startsOn === targetDateIso) {
      return;
    }
    this.entryMoved.emit({ entry: dragged, targetDateIso });
  }
}
