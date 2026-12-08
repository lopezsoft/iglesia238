import { Inject, Injectable } from '@nestjs/common';
import {
  CONGREGATION_LOOKUP,
  type CongregationLookup,
} from '../../../../common/accounting/congregation-lookup.port.js';
import { requireCongregationScope } from '../../../../common/accounting/congregation-scope.js';
import { InvalidInputException } from '../../../../common/errors/domain.exception.js';
import { csvDate } from '../../../../common/export/csv-document.js';
import { fileSlug } from '../../../../common/reports/report-format.js';
import { ReportIssuer } from '../../../../common/reports/report-issuer.js';
import type { ReportRow } from '../../../../common/reports/report-pdf.js';
import { formatSignatureLabel } from '../../../../common/reports/report-signatories.js';
import type { TenantContext } from '../../../../common/tenancy/tenant-context.js';
import type { TenantScope } from '../../../../common/tenancy/tenant-scope.js';
import type {
  ScheduleEventData,
  ScheduleEventScopeValue,
  ScheduleEventStatusValue,
} from '../../domain/planning.models.js';
import { formatTimeRange } from '../../domain/time-window.js';
import {
  PLANNING_READER,
  type PlanningReader,
} from '../ports/planning.repository.port.js';
import { assertPlanningYear } from '../use-cases/planning-helpers.js';
import type {
  PlanningExportRequest,
  PlanningExportStrategy,
} from './planning-export.strategy.js';

const MONTH_NAMES_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
] as const;

const STATUS_LABELS: Readonly<Record<ScheduleEventStatusValue, string>> = {
  TENTATIVE: 'Tentativo',
  CONFIRMED: 'Confirmado',
  RESCHEDULED: 'Reprogramado',
  COMPLETED: 'Realizado',
  CANCELLED: 'Cancelado',
};

const SCOPE_LABELS: Readonly<Record<ScheduleEventScopeValue, string>> = {
  CONGREGATION_WIDE: 'Toda la iglesia',
  DIRECTIVE_ONLY: 'Solo directiva',
  EXTERNAL: 'Externo',
};

function formatDateSpan(event: ScheduleEventData): string {
  return event.startsOn === event.endsOn
    ? csvDate(event.startsOn)
    : `${csvDate(event.startsOn)} al ${csvDate(event.endsOn)}`;
}

function monthDateRange(year: number, month: number): { from: string; to: string } {
  const mm = String(month).padStart(2, '0');
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    from: `${year}-${mm}-01`,
    to: `${year}-${mm}-${String(lastDay).padStart(2, '0')}`,
  };
}

@Injectable()
export class PlanningPdfExporter implements PlanningExportStrategy {
  readonly format = 'pdf' as const;

  constructor(
    @Inject(PLANNING_READER) private readonly reader: PlanningReader,
    @Inject(CONGREGATION_LOOKUP)
    private readonly congregations: CongregationLookup,
    private readonly issuer: ReportIssuer,
  ) {}

  async export(
    tenant: TenantContext,
    request: PlanningExportRequest,
  ): Promise<{ filename: string; content: Buffer }> {
    if (request.month !== undefined && request.month !== null) {
      return this.monthlyPdf(
        tenant,
        request.year,
        request.month,
        request.directiveId ?? null,
      );
    }
    return this.annualPdf(tenant, request.year, request.directiveId ?? null);
  }

  async annualPdf(
    tenant: TenantContext,
    year: number,
    directiveId: number | null,
  ): Promise<{ filename: string; content: Buffer }> {
    const scope = requireCongregationScope(
      tenant,
      'exportar el cronograma anual en PDF',
    );
    assertPlanningYear(year);

    const [congregationName, schedule, events, sigBundle] = await Promise.all([
      this.congregations.nameOf(scope, scope.requireCongregationId()),
      this.reader.findScheduleByYear(scope, year),
      this.reader.listEvents(scope, {
        year,
        ...(directiveId !== null ? { directiveId } : {}),
      }),
      this.signatoriesAndMotto(scope),
    ]);

    const active = events.filter((e) => e.status !== 'CANCELLED');
    const directiveLabel =
      directiveId !== null && active.length > 0
        ? ` · ${active[0].directiveName}`
        : '';

    const rows: ReportRow[] = active.map((event) => ({
      cells: [
        formatDateSpan(event),
        formatTimeRange(event),
        event.directiveName,
        event.title,
        event.spaceName ?? event.externalLocation ?? 'Por definir',
        event.responsibleMemberName ?? SCOPE_LABELS[event.scope],
        `${STATUS_LABELS[event.status]}${event.hasWarnings ? ' (Simult.)' : ''}`,
      ],
    }));

    const notes: string[] = [];
    if (schedule?.approvalActaRef) {
      notes.push(`Acta de aprobación Junta Local: ${schedule.approvalActaRef}.`);
    }
    if (sigBundle.motto) {
      notes.push(sigBundle.motto);
    }

    const content = await this.issuer.pdf(scope, {
      title: `Cronograma Anual de Directivas · ${year}${directiveLabel}`,
      subtitle: `${congregationName ?? 'Congregación'} · Programación consolidada por Junta Local y Secretaría`,
      orientation: 'landscape',
      summary: [
        { label: 'Año', value: String(year) },
        { label: 'Actividades vigentes', value: String(active.length) },
        {
          label: 'Con advertencia simultánea',
          value: String(active.filter((e) => e.hasWarnings).length),
        },
        {
          label: 'Estado cronograma',
          value: schedule?.status ?? 'DRAFT',
        },
      ],
      columns: [
        { header: 'Fecha', weight: 1.4 },
        { header: 'Horario', weight: 1.2 },
        { header: 'Directiva / Comité', weight: 1.6 },
        { header: 'Actividad', weight: 2.8 },
        { header: 'Lugar / Espacio', weight: 1.5 },
        { header: 'Responsable / Alcance', weight: 1.5 },
        { header: 'Estado', weight: 1.2 },
      ],
      rows,
      emptyMessage: `No hay actividades programadas en el cronograma ${year}.`,
      notes,
      signatures: sigBundle.signatures,
    });

    const slug = fileSlug(congregationName ?? 'congregacion');
    return {
      filename: `cronograma-anual-${slug}-${year}.pdf`,
      content,
    };
  }

  async monthlyPdf(
    tenant: TenantContext,
    year: number,
    month: number,
    directiveId: number | null,
  ): Promise<{ filename: string; content: Buffer }> {
    const scope = requireCongregationScope(
      tenant,
      'exportar el cronograma mensual en PDF',
    );
    assertPlanningYear(year);
    if (!Number.isInteger(month) || month < 1 || month > 12) {
      throw new InvalidInputException('El mes debe estar entre 1 y 12.');
    }

    const range = monthDateRange(year, month);
    const [congregationName, events, sigBundle] = await Promise.all([
      this.congregations.nameOf(scope, scope.requireCongregationId()),
      this.reader.listEvents(scope, {
        year,
        from: range.from,
        to: range.to,
        ...(directiveId !== null ? { directiveId } : {}),
      }),
      this.signatoriesAndMotto(scope),
    ]);

    const active = events.filter((e) => e.status !== 'CANCELLED');
    const monthName = MONTH_NAMES_ES[month - 1];
    const rows: ReportRow[] = active.map((event) => ({
      cells: [
        formatDateSpan(event),
        formatTimeRange(event),
        event.directiveName,
        event.title,
        event.spaceName ?? event.externalLocation ?? 'Por definir',
        event.responsibleMemberName ?? SCOPE_LABELS[event.scope],
        STATUS_LABELS[event.status],
      ],
    }));

    const content = await this.issuer.pdf(scope, {
      title: `Cronograma Mensual · ${monthName} ${year}`,
      subtitle: `${congregationName ?? 'Congregación'} · Cartelera oficial de actividades`,
      orientation: 'landscape',
      summary: [
        { label: 'Mes', value: `${monthName} ${year}` },
        { label: 'Actividades del mes', value: String(active.length) },
      ],
      columns: [
        { header: 'Fecha', weight: 1.4 },
        { header: 'Horario', weight: 1.2 },
        { header: 'Directiva / Comité', weight: 1.6 },
        { header: 'Actividad', weight: 2.8 },
        { header: 'Lugar / Espacio', weight: 1.5 },
        { header: 'Responsable / Alcance', weight: 1.5 },
        { header: 'Estado', weight: 1.2 },
      ],
      rows,
      emptyMessage: `No hay actividades programadas para ${monthName} de ${year}.`,
      notes: sigBundle.motto ? [sigBundle.motto] : [],
      signatures: sigBundle.signatures,
    });

    const slug = fileSlug(congregationName ?? 'congregacion');
    return {
      filename: `cronograma-${slug}-${year}-${String(month).padStart(2, '0')}.pdf`,
      content,
    };
  }

  private async signatoriesAndMotto(
    scope: TenantScope,
  ): Promise<{ signatures: string[]; motto: string | null }> {
    const sig = await this.issuer.signatories(scope);
    const pastorExtra = sig?.pastorDocument
      ? `C.C. ${sig.pastorDocument}`
      : undefined;
    return {
      signatures: [
        formatSignatureLabel(sig?.pastorName, 'Pastor(a)', pastorExtra),
        formatSignatureLabel(null, 'Secretario(a) Junta Local'),
        formatSignatureLabel(sig?.fiscalName, 'Fiscal / Revisor'),
      ],
      motto: sig?.motto ?? null,
    };
  }
}
