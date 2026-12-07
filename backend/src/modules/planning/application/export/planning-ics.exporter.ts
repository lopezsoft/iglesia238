import { Inject, Injectable } from '@nestjs/common';
import {
  CONGREGATION_LOOKUP,
  type CongregationLookup,
} from '../../../../common/accounting/congregation-lookup.port.js';
import { requireCongregationScope } from '../../../../common/accounting/congregation-scope.js';
import { fileSlug } from '../../../../common/reports/report-format.js';
import type { TenantContext } from '../../../../common/tenancy/tenant-context.js';
import { BUSINESS_TIME_ZONE, Clock } from '../../../../common/time/bogota-time.js';
import {
  dayIndexOf,
  formatMinute,
  isoDateFromDayIndex,
} from '../../domain/time-window.js';
import {
  PLANNING_READER,
  type PlanningReader,
} from '../ports/planning.repository.port.js';
import { assertPlanningYear } from '../use-cases/planning-helpers.js';
import type {
  PlanningExportRequest,
  PlanningExportStrategy,
} from './planning-export.strategy.js';

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function foldIcsLine(line: string): string {
  if (line.length <= 75) {
    return line;
  }
  const chunks: string[] = [line.slice(0, 75)];
  let pos = 75;
  while (pos < line.length) {
    chunks.push(` ${line.slice(pos, pos + 74)}`);
    pos += 74;
  }
  return chunks.join('\r\n');
}

function compactDate(isoDate: string): string {
  return isoDate.replace(/-/g, '');
}

function compactLocalDateTime(isoDate: string, minute: number): string {
  if (minute >= 1440) {
    const nextDay = isoDateFromDayIndex(dayIndexOf(isoDate) + 1);
    return `${compactDate(nextDay)}T000000`;
  }
  return `${compactDate(isoDate)}T${formatMinute(minute).replace(':', '')}00`;
}

@Injectable()
export class PlanningIcsExporter implements PlanningExportStrategy {
  readonly format = 'ics' as const;

  constructor(
    @Inject(PLANNING_READER) private readonly reader: PlanningReader,
    @Inject(CONGREGATION_LOOKUP)
    private readonly congregations: CongregationLookup,
    private readonly clock: Clock,
  ) {}

  async export(
    tenant: TenantContext,
    request: PlanningExportRequest,
  ): Promise<{ filename: string; content: string }> {
    return this.annualIcs(tenant, request.year, request.directiveId ?? null);
  }

  async annualIcs(
    tenant: TenantContext,
    year: number,
    directiveId: number | null,
  ): Promise<{ filename: string; content: string }> {
    const scope = requireCongregationScope(
      tenant,
      'exportar el calendario en formato ICS',
    );
    assertPlanningYear(year);

    const [congregationName, events] = await Promise.all([
      this.congregations.nameOf(scope, scope.requireCongregationId()),
      this.reader.listEvents(scope, {
        year,
        ...(directiveId !== null ? { directiveId } : {}),
      }),
    ]);

    const dtstamp = this.clock
      .now()
      .toISOString()
      .replace(/[-:]/g, '')
      .replace(/\.\d{3}Z$/, 'Z');
    const calName = escapeIcsText(
      `Cronograma ${year} · ${congregationName ?? 'Iglesia 238'}`,
    );

    const lines: string[] = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Iglesia 238//Cronograma Anual Directivas//ES',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      `X-WR-CALNAME:${calName}`,
      `X-WR-TIMEZONE:${BUSINESS_TIME_ZONE}`,
      'BEGIN:VTIMEZONE',
      `TZID:${BUSINESS_TIME_ZONE}`,
      'BEGIN:STANDARD',
      'DTSTART:19700101T000000',
      'TZOFFSETFROM:-0500',
      'TZOFFSETTO:-0500',
      'TZNAME:-05',
      'END:STANDARD',
      'END:VTIMEZONE',
    ];

    for (const event of events) {
      if (event.status === 'CANCELLED') {
        continue;
      }
      const location = event.spaceName ?? event.externalLocation ?? '';
      const descriptionParts = [
        `Directiva: ${event.directiveName}`,
        event.responsibleMemberName
          ? `Responsable: ${event.responsibleMemberName}`
          : '',
        event.description ?? '',
        event.conflictNote ? `Nota: ${event.conflictNote}` : '',
      ].filter(Boolean);

      lines.push('BEGIN:VEVENT');
      lines.push(
        `UID:iglesia238-event-${event.id}-${year}@iglesia238.com`,
      );
      lines.push(`DTSTAMP:${dtstamp}`);
      if (event.isAllDay) {
        const exclusiveEnd = isoDateFromDayIndex(dayIndexOf(event.endsOn) + 1);
        lines.push(`DTSTART;VALUE=DATE:${compactDate(event.startsOn)}`);
        lines.push(`DTEND;VALUE=DATE:${compactDate(exclusiveEnd)}`);
      } else {
        lines.push(
          `DTSTART;TZID=${BUSINESS_TIME_ZONE}:${compactLocalDateTime(event.startsOn, event.startMinute ?? 0)}`,
        );
        lines.push(
          `DTEND;TZID=${BUSINESS_TIME_ZONE}:${compactLocalDateTime(event.endsOn, event.endMinute ?? 1440)}`,
        );
      }
      lines.push(
        `SUMMARY:${escapeIcsText(`[${event.directiveName}] ${event.title}`)}`,
      );
      if (descriptionParts.length > 0) {
        lines.push(
          `DESCRIPTION:${escapeIcsText(descriptionParts.join('\n'))}`,
        );
      }
      if (location) {
        lines.push(`LOCATION:${escapeIcsText(location)}`);
      }
      lines.push(`CATEGORIES:${event.category}`);
      lines.push(
        `STATUS:${event.status === 'TENTATIVE' ? 'TENTATIVE' : 'CONFIRMED'}`,
      );
      lines.push('END:VEVENT');
    }

    lines.push('END:VCALENDAR');
    const content = `${lines.map(foldIcsLine).join('\r\n')}\r\n`;
    const slug = fileSlug(congregationName ?? 'congregacion');

    return {
      filename: `cronograma-${slug}-${year}.ics`,
      content,
    };
  }
}
