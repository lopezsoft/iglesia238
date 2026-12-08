import { Inject, Injectable } from '@nestjs/common';
import {
  CONGREGATION_LOOKUP,
  type CongregationLookup,
} from '../../../../common/accounting/congregation-lookup.port.js';
import { requireCongregationScope } from '../../../../common/accounting/congregation-scope.js';
import { csvDate, toCsvDocument } from '../../../../common/export/csv-document.js';
import { fileSlug } from '../../../../common/reports/report-format.js';
import type { TenantContext } from '../../../../common/tenancy/tenant-context.js';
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

@Injectable()
export class PlanningCsvExporter implements PlanningExportStrategy {
  readonly format = 'csv' as const;

  constructor(
    @Inject(PLANNING_READER) private readonly reader: PlanningReader,
    @Inject(CONGREGATION_LOOKUP)
    private readonly congregations: CongregationLookup,
  ) {}

  async export(
    tenant: TenantContext,
    request: PlanningExportRequest,
  ): Promise<{ filename: string; content: string }> {
    return this.annualCsv(tenant, request.year, request.directiveId ?? null);
  }

  async annualCsv(
    tenant: TenantContext,
    year: number,
    directiveId: number | null,
  ): Promise<{ filename: string; content: string }> {
    const scope = requireCongregationScope(
      tenant,
      'exportar el cronograma en CSV',
    );
    assertPlanningYear(year);

    const [congregationName, events] = await Promise.all([
      this.congregations.nameOf(scope, scope.requireCongregationId()),
      this.reader.listEvents(scope, {
        year,
        ...(directiveId !== null ? { directiveId } : {}),
        includeCancelled: true,
      }),
    ]);

    const headers = [
      'Fecha inicio',
      'Fecha fin',
      'Horario',
      'Directiva / Comité',
      'Título',
      'Categoría',
      'Alcance',
      'Espacio / Lugar',
      'Responsable',
      'Estado',
      'Simultaneidad',
      'Nota coordinación',
      'Descripción',
    ];

    const rows = events.map((event) => [
      csvDate(event.startsOn),
      csvDate(event.endsOn),
      formatTimeRange(event),
      event.directiveName,
      event.title,
      event.category,
      event.scope,
      event.spaceName ?? event.externalLocation ?? '',
      event.responsibleMemberName ?? '',
      event.status,
      event.hasWarnings ? 'Con advertencia confirmada' : 'Sin cruce',
      event.conflictNote ?? '',
      event.description ?? '',
    ]);

    const slug = fileSlug(congregationName ?? 'congregacion');
    return {
      filename: `cronograma-${slug}-${year}.csv`,
      content: toCsvDocument(headers, rows),
    };
  }
}
