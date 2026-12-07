import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { CustomTooltipDirective } from '../../../shared/ui/custom-tooltip.directive';
import {
  buildYearGrid,
  CalendarEntry,
  formatEntryTimeLabel,
  MonthDayCell,
  WEEKDAY_SHORT_LABELS,
} from '../data/calendar-grid.helper';

@Component({
  selector: 'app-year-grid-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CustomTooltipDirective],
  styleUrl: './year-grid-view.component.scss',
  template: `
    <div class="year-grid" role="region" [attr.aria-label]="'Vista de 12 meses ' + year()">
      @for (month of months(); track month.monthIndex) {
        <section class="mini-month card">
          <header class="mini-month__header">
            <button
              type="button"
              class="mini-month__title"
              (click)="monthSelected.emit(month.monthIndex)"
            >
              {{ month.title }}
            </button>
            <span class="badge">{{ month.totalEntriesCount }}</span>
          </header>

          <div class="mini-month__weekdays" aria-hidden="true">
            @for (w of weekdays; track w) {
              <span>{{ w }}</span>
            }
          </div>

          <div class="mini-month__weeks">
            @for (week of month.weeks; track $index) {
              <div class="mini-month__row">
                @for (cell of week; track cell.isoDate) {
                  @if (cell.inMonth) {
                    <button
                      type="button"
                      class="mini-day"
                      [class.mini-day--today]="cell.isoDate === today()"
                      [class.mini-day--selected]="cell.isoDate === selectedDate()"
                      [class.mini-day--busy]="cell.entries.length > 0"
                      [class.mini-day--multi]="cell.hasMultiDay"
                      [class.mini-day--warning]="cell.hasWarnings"
                      [appCustomTooltip]="tooltipFor(cell)"
                      (click)="daySelected.emit(cell.isoDate)"
                      (dblclick)="quickCreate.emit(cell.isoDate)"
                    >
                      <span class="mini-day__num">{{ cell.dayOfMonth }}</span>
                      @if (cell.entries.length > 0) {
                        <span class="mini-day__dots" aria-hidden="true">
                          @for (tone of cell.toneDots; track tone) {
                            <span class="mini-day__dot" [attr.data-tone]="tone"></span>
                          }
                          @if (cell.entries.length > 4) {
                            <span class="mini-day__plus">+</span>
                          }
                        </span>
                      }
                    </button>
                  } @else {
                    <span class="mini-day mini-day--empty" aria-hidden="true"></span>
                  }
                }
              </div>
            }
          </div>
        </section>
      }
    </div>
  `,
})
export class YearGridViewComponent {
  readonly year = input.required<number>();
  readonly today = input.required<string>();
  readonly selectedDate = input<string | null>(null);
  readonly entries = input.required<readonly CalendarEntry[]>();

  readonly monthSelected = output<number>();
  readonly daySelected = output<string>();
  readonly quickCreate = output<string>();

  protected readonly weekdays = WEEKDAY_SHORT_LABELS;
  protected readonly months = computed(() => buildYearGrid(this.year(), this.entries()));

  protected tooltipFor(cell: MonthDayCell): string {
    if (cell.entries.length === 0) {
      return `${cell.isoDate}: Sin actividades (doble clic para programar)`;
    }
    const lines = cell.entries
      .slice(0, 4)
      .map((e) => `• ${formatEntryTimeLabel(e)} [${e.directiveName}] ${e.title}`);
    if (cell.entries.length > 4) {
      lines.push(`+${cell.entries.length - 4} más (clic para ver todas)`);
    }
    return lines.join(' | ');
  }
}
