import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { EmptyStateComponent } from '../../../shared/ui/feedback.components';
import { StatusBadgeComponent } from '../../../shared/ui/status-badge.component';
import {
  CalendarEntry,
  formatEntryTimeLabel,
  MONTH_NAMES_ES,
} from '../data/calendar-grid.helper';
import {
  CATEGORY_LABELS,
  EVENT_STATUS_META,
  SCOPE_LABELS,
} from '../data/planning.models';

interface AgendaGroup {
  readonly monthIndex: number;
  readonly label: string;
  readonly items: readonly CalendarEntry[];
}

@Component({
  selector: 'app-agenda-list-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [EmptyStateComponent, StatusBadgeComponent],
  styleUrl: './agenda-list-view.component.scss',
  template: `
    @if (groups().length === 0) {
      <section class="card">
        <app-empty-state
          icon="calendar"
          title="Sin actividades en el filtro actual"
          description="Ajusta las directivas seleccionadas, el espacio o el texto de búsqueda."
        />
      </section>
    } @else {
      <div class="agenda-list" role="region" [attr.aria-label]="'Agenda cronológica ' + year()">
        @for (group of groups(); track group.monthIndex) {
          <section class="card agenda-month">
            <header class="agenda-month__header">
              <h2>{{ group.label }} {{ year() }}</h2>
              <span class="badge">{{ group.items.length }} actividad(es)</span>
            </header>

            <div class="table-wrap">
              <table class="agenda-table">
                <thead>
                  <tr>
                    <th>Fecha</th>
                    <th>Horario</th>
                    <th>Directiva</th>
                    <th>Actividad (título completo)</th>
                    <th>Espacio / Alcance</th>
                    <th>Estado</th>
                  </tr>
                </thead>
                <tbody>
                  @for (entry of group.items; track entry.key) {
                    <tr class="agenda-row" (click)="entryClicked.emit(entry)">
                      <td class="agenda-row__date">
                        {{ formatSpan(entry) }}
                      </td>
                      <td>{{ timeLabel(entry) }}</td>
                      <td>
                        <span class="agenda-dir" [attr.data-tone]="entry.toneIndex">
                          {{ entry.directiveName }}
                        </span>
                      </td>
                      <td>
                        <div class="agenda-row__title">{{ entry.title }}</div>
                        <div class="agenda-row__sub">
                          {{ categoryLabel(entry) }}
                          @if (entry.hasWarnings) {
                            <span class="badge badge--warning">Simultáneo</span>
                          }
                          @if (entry.isProposed) {
                            <span class="badge badge--info">Pendiente Junta</span>
                          }
                        </div>
                      </td>
                      <td>
                        <div>{{ entry.spaceName ?? entry.externalLocation ?? 'Por definir' }}</div>
                        <div class="agenda-row__sub">{{ scopeLabel(entry) }}</div>
                      </td>
                      <td>
                        <app-status-badge [label]="statusLabel(entry)" [tone]="statusTone(entry)" />
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </section>
        }
      </div>
    }
  `,
})
export class AgendaListViewComponent {
  readonly year = input.required<number>();
  readonly entries = input.required<readonly CalendarEntry[]>();
  readonly entryClicked = output<CalendarEntry>();

  protected readonly groups = computed<readonly AgendaGroup[]>(() => {
    const byMonth = new Map<number, CalendarEntry[]>();
    const sorted = [...this.entries()].sort(
      (a, b) =>
        a.startsOn.localeCompare(b.startsOn) ||
        (a.startMinute ?? 0) - (b.startMinute ?? 0) ||
        a.title.localeCompare(b.title, 'es'),
    );
    for (const entry of sorted) {
      const mIdx = Number(entry.startsOn.slice(5, 7)) - 1;
      const list = byMonth.get(mIdx) ?? [];
      list.push(entry);
      byMonth.set(mIdx, list);
    }
    return [...byMonth.entries()]
      .sort(([a], [b]) => a - b)
      .map(([monthIndex, items]) => ({
        monthIndex,
        label: MONTH_NAMES_ES[monthIndex] ?? '',
        items,
      }));
  });

  protected timeLabel(entry: CalendarEntry): string {
    return formatEntryTimeLabel(entry);
  }

  protected formatSpan(entry: CalendarEntry): string {
    return entry.startsOn === entry.endsOn
      ? entry.startsOn
      : `${entry.startsOn} → ${entry.endsOn}`;
  }

  protected categoryLabel(entry: CalendarEntry): string {
    const cat = entry.eventRef?.category ?? entry.proposedRef?.category ?? 'OTHER';
    return CATEGORY_LABELS[cat];
  }

  protected scopeLabel(entry: CalendarEntry): string {
    const scope = entry.eventRef?.scope ?? entry.proposedRef?.scope ?? 'CONGREGATION_WIDE';
    return SCOPE_LABELS[scope];
  }

  protected statusLabel(entry: CalendarEntry): string {
    if (entry.status === 'PROPOSED_ITEM') {
      return 'Propuesta de plan';
    }
    return EVENT_STATUS_META[entry.status].label;
  }

  protected statusTone(entry: CalendarEntry) {
    if (entry.status === 'PROPOSED_ITEM') {
      return 'info' as const;
    }
    return EVENT_STATUS_META[entry.status].tone;
  }
}
