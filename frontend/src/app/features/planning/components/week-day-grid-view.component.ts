import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { CustomTooltipDirective } from '../../../shared/ui/custom-tooltip.directive';
import {
  buildDayColumnLayout,
  buildWeekColumns,
  CalendarEntry,
  formatEntryTimeLabel,
} from '../data/calendar-grid.helper';

export interface QuickSlotRequest {
  readonly isoDate: string;
  readonly startMinute: number;
  readonly endMinute: number;
}

@Component({
  selector: 'app-week-day-grid-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CustomTooltipDirective],
  styleUrl: './week-day-grid-view.component.scss',
  template: `
    <div
      class="time-grid card"
      role="region"
      [attr.aria-label]="mode() === 'week' ? 'Vista semanal por horario' : 'Vista diaria por horario'"
    >
      <!-- Column headers -->
      <div class="time-grid__head" [style.--col-count]="columns().length">
        <div class="time-grid__corner">Hora</div>
        @for (col of columns(); track col.isoDate) {
          <button
            type="button"
            class="time-grid__day-head"
            [class.time-grid__day-head--today]="col.isoDate === today()"
            (click)="daySelected.emit(col.isoDate)"
          >
            <span class="time-grid__weekday">{{ col.weekdayLabel }}</span>
            <span class="time-grid__daynum">{{ col.dayNumber }}</span>
          </button>
        }
      </div>

      <!-- All-day / multi-day banner -->
      <div class="time-grid__allday" [style.--col-count]="columns().length">
        <div class="time-grid__allday-label">Todo el día</div>
        @for (col of columns(); track col.isoDate) {
          <div class="time-grid__allday-cell">
            @for (item of col.allDayEntries; track item.key) {
              <button
                type="button"
                class="allday-chip"
                [attr.data-tone]="item.toneIndex"
                [class.allday-chip--proposed]="item.isProposed"
                [appCustomTooltip]="tooltipFor(item)"
                (click)="entryClicked.emit(item)"
              >
                @if (item.hasWarnings) {
                  <span class="time-warn-dot" aria-hidden="true">!</span>
                }
                [{{ item.directiveName }}] {{ item.title }}
              </button>
            }
          </div>
        }
      </div>

      <!-- Timed 24h proportional grid with sweep-line parallel columns -->
      <div class="time-grid__scroll">
        <div class="time-grid__body" [style.--col-count]="columns().length">
          <div class="time-grid__hours" aria-hidden="true">
            @for (h of hours; track h) {
              <div class="time-grid__hour-label">{{ formatHour(h) }}</div>
            }
          </div>

          @for (col of columns(); track col.isoDate) {
            <div class="time-grid__col">
              @for (h of hours; track h) {
                <button
                  type="button"
                  class="time-grid__slot"
                  [attr.aria-label]="'Programar el ' + col.isoDate + ' a las ' + formatHour(h)"
                  (click)="onSlotClick(col.isoDate, h)"
                ></button>
              }

              @for (item of col.timedPlacements; track item.entry.key) {
                <button
                  type="button"
                  class="timed-block"
                  [attr.data-tone]="item.entry.toneIndex"
                  [class.timed-block--proposed]="item.entry.isProposed"
                  [class.timed-block--warning]="item.entry.hasWarnings"
                  [style.top.%]="item.topPct"
                  [style.height.%]="item.heightPct"
                  [style.left.%]="item.leftPct"
                  [style.width.%]="item.widthPct"
                  [appCustomTooltip]="tooltipFor(item.entry)"
                  (click)="$event.stopPropagation(); entryClicked.emit(item.entry)"
                >
                  <span class="timed-block__top">
                    <span>{{ item.startLabel }}–{{ item.endLabel }}</span>
                    @if (item.entry.hasWarnings) {
                      <span class="time-warn-dot" aria-hidden="true">!</span>
                    }
                  </span>
                  <span class="timed-block__title">{{ item.entry.title }}</span>
                  <span class="timed-block__meta">{{ item.entry.directiveName }}</span>
                </button>
              }
            </div>
          }
        </div>
      </div>
    </div>
  `,
})
export class WeekDayGridViewComponent {
  readonly mode = input.required<'week' | 'day'>();
  readonly anchorDate = input.required<string>();
  readonly today = input.required<string>();
  readonly entries = input.required<readonly CalendarEntry[]>();
  readonly canManage = input(false);

  readonly daySelected = output<string>();
  readonly quickSlot = output<QuickSlotRequest>();
  readonly entryClicked = output<CalendarEntry>();

  protected readonly hours = Array.from({ length: 24 }, (_, i) => i);

  protected readonly columns = computed(() =>
    this.mode() === 'week'
      ? buildWeekColumns(this.anchorDate(), this.entries())
      : [buildDayColumnLayout(this.anchorDate(), this.entries())],
  );

  protected formatHour(hour: number): string {
    return `${String(hour).padStart(2, '0')}:00`;
  }

  protected tooltipFor(entry: CalendarEntry): string {
    const place = entry.spaceName ?? entry.externalLocation ?? 'Por definir';
    return `${formatEntryTimeLabel(entry)} · ${entry.directiveName} · ${entry.title} (${place})`;
  }

  protected onSlotClick(isoDate: string, hour: number): void {
    if (!this.canManage()) {
      this.daySelected.emit(isoDate);
      return;
    }
    const startMinute = hour * 60;
    const endMinute = Math.min(1440, startMinute + 120);
    this.quickSlot.emit({ isoDate, startMinute, endMinute });
  }
}
