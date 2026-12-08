import type { TenantContext } from '../../../../common/tenancy/tenant-context.js';

export interface PlanningExportFile {
  readonly filename: string;
  readonly content: string | Buffer;
}

export interface PlanningExportRequest {
  readonly year: number;
  readonly month?: number | null;
  readonly directiveId?: number | null;
}

/** Contrato Strategy para exportadores del cronograma anual (PDF, CSV, ICS). */
export interface PlanningExportStrategy {
  readonly format: 'pdf' | 'csv' | 'ics';
  export(
    tenant: TenantContext,
    request: PlanningExportRequest,
  ): Promise<PlanningExportFile>;
}
