import type { TenantScope } from '../tenancy/tenant-scope.js';

export const REPORT_SIGNATORIES_READER = Symbol('REPORT_SIGNATORIES_READER');

/** Datos reales de los firmantes y el lema institucional de una congregación para impresos oficiales. */
export interface CongregationSignatories {
  readonly pastorName: string | null;
  readonly pastorDocument: string | null;
  readonly pastorDocumentPlace: string | null;
  readonly treasurerName: string | null;
  readonly fiscalName: string | null;
  readonly motto: string | null;
}

export interface ReportSignatoriesReader {
  find(scope: TenantScope): Promise<CongregationSignatories | null>;
}

/** Construye la etiqueta multi-línea de firma con nombre y cédula opcional para actas y reportes PDF. */
export function formatSignatureLabel(
  name: string | null | undefined,
  roleLabel: string,
  extraLine?: string | null,
): string {
  const cleanName = name?.trim();
  const cleanExtra = extraLine?.trim();
  if (!cleanName) {
    return roleLabel;
  }
  return cleanExtra
    ? `${cleanName}\n${roleLabel}\n${cleanExtra}`
    : `${cleanName}\n${roleLabel}`;
}
