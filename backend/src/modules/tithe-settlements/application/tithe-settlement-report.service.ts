import { Inject, Injectable, Optional } from '@nestjs/common';
import { requireCongregationScope } from '../../../common/accounting/congregation-scope.js';
import { csvDate, toCsvDocument } from '../../../common/export/csv-document.js';
import {
  fileSlug,
  formatLongDate,
  formatMoney,
  formatPercent,
  formatShortDate,
} from '../../../common/reports/report-format.js';
import { ReportIssuer } from '../../../common/reports/report-issuer.js';
import type { ReportRow } from '../../../common/reports/report-pdf.js';
import { formatSignatureLabel } from '../../../common/reports/report-signatories.js';
import type { TenantContext } from '../../../common/tenancy/tenant-context.js';
import type { TenantScope } from '../../../common/tenancy/tenant-scope.js';
import { bogotaDateOf } from '../../../common/time/bogota-time.js';
import { PdfkitTitheVoucherRenderer } from '../infrastructure/pdfkit-tithe-voucher.renderer.js';
import { GetTitheSettlementUseCase } from './list-tithe-settlements.use-case.js';
import { effectiveRates } from './tithe-allocation.js';
import { settlementNumber } from './tithe-range.js';
import {
  TITHE_SETTLEMENT_READER,
  type TitheSettlementReader,
} from './tithe-settlement.ports.js';
import type {
  SettlementCashLine,
  SettlementRecord,
  TitheContributionRow,
  TitheSettlementDetail,
} from './tithe-settlement.models.js';

const PAYMENT_METHOD_LABELS: Readonly<Record<string, string>> = {
  CASH: 'Efectivo',
  BANK_TRANSFER: 'Transferencia',
  CARD: 'Datáfono',
  BANK_DEPOSIT: 'Consignación',
  OTHER: 'Otro',
};

function afterNationalBalance(
  grossTithe: number,
  nationalShare: number,
): number {
  return Math.round((grossTithe - nationalShare) * 100) / 100;
}

function contributionRow(row: TitheContributionRow): ReportRow {
  return {
    cells: [
      row.receiptNumber ?? '—',
      formatShortDate(row.receivedOn),
      row.contributorName ?? 'Anónimo',
      row.memberCode ?? '—',
      PAYMENT_METHOD_LABELS[row.paymentMethod] ?? row.paymentMethod,
      formatMoney(row.amount),
    ],
  };
}

/** What each cash line says: where the money of the settlement went, or that it was reversed. */
function cashLineNote(line: SettlementCashLine): string {
  const target = `${line.accountCode} · ${line.accountName}, fondo ${line.fundName}`;
  const verb = line.direction === 'OUT' ? 'Egreso' : 'Ingreso';
  const reversal = line.isReversal ? ' (reversa por anulación)' : '';
  return `${verb} de caja${reversal}: ${line.description}, ${formatMoney(line.amount)} (${target}).`;
}

function annualPdfRow(row: SettlementRecord): ReportRow {
  const balance = afterNationalBalance(row.grossTithe, row.nationalShare);
  return {
    cells: [
      settlementNumber(row),
      formatShortDate(row.settledOn),
      `${formatShortDate(row.coveredFrom)} al ${formatShortDate(row.coveredTo)}`,
      String(row.contributionCount),
      formatMoney(row.grossTithe),
      formatMoney(row.nationalShare),
      formatMoney(balance),
      formatMoney(row.localFundShare),
      formatMoney(row.pastorNet),
    ],
  };
}

/**
 * The record of a tithe settlement (LD) as a document to sign and file: who settled, the period, the tithes included,
 * how the gross was split and where the cash movements were booked. A voided settlement prints too, marked as voided,
 * because it still exists in the books.
 */
@Injectable()
export class TitheSettlementReportService {
  constructor(
    private readonly settlements: GetTitheSettlementUseCase,
    private readonly issuer: ReportIssuer,
    @Optional()
    @Inject(TITHE_SETTLEMENT_READER)
    private readonly reader?: TitheSettlementReader,
    @Optional()
    private readonly voucherRenderer: PdfkitTitheVoucherRenderer = new PdfkitTitheVoucherRenderer(),
  ) {}

  async pdf(
    tenant: TenantContext,
    id: number,
  ): Promise<{ filename: string; content: Buffer }> {
    const detail = await this.settlements.execute(tenant, id);
    const scope = requireCongregationScope(
      tenant,
      'imprimir el acta de liquidación',
    );
    const voided = detail.status === 'VOIDED';
    const rows = detail.contributions.map(contributionRow);
    const rates = effectiveRates({
      nationalShareRate: detail.nationalShareRate,
      localFundRate: detail.localFundRate,
    });
    const balanceAfterNational = afterNationalBalance(
      detail.grossTithe,
      detail.nationalShare,
    );
    const signatures = await this.resolveSignatures(scope);

    const content = await this.issuer.pdf(scope, {
      title: 'Acta de liquidación de diezmos',
      subtitle: `${detail.number} · Del ${formatShortDate(detail.coveredFrom)} al ${formatShortDate(detail.coveredTo)}${voided ? ' · ANULADA' : ''}`,
      orientation: 'portrait',
      summary: [
        { label: 'Diezmo bruto', value: formatMoney(detail.grossTithe) },
        {
          label: `Cuota nacional (${formatPercent(rates.nationalShare)})`,
          value: formatMoney(detail.nationalShare),
        },
        {
          label: 'Saldo tras T. Nacional',
          value: formatMoney(balanceAfterNational),
        },
        {
          label: `Fondo local (${formatPercent(detail.localFundRate)} s/saldo · ${formatPercent(rates.localFundShare)})`,
          value: formatMoney(detail.localFundShare),
        },
        {
          label: `Neto del pastor (${formatPercent(rates.pastorNet)})`,
          value: formatMoney(detail.pastorNet),
        },
      ],
      columns: [
        { header: 'Recibo', weight: 1.5 },
        { header: 'Fecha', weight: 1.2 },
        { header: 'Aportante', weight: 3 },
        { header: 'Carné', weight: 1.2 },
        { header: 'Forma de pago', weight: 1.5 },
        { header: 'Valor', weight: 1.4, align: 'right' },
      ],
      rows,
      totals:
        rows.length > 0
          ? [
              '',
              '',
              '',
              '',
              `Total (${detail.contributions.length})`,
              formatMoney(
                detail.contributions.reduce((sum, row) => sum + row.amount, 0),
              ),
            ]
          : undefined,
      emptyMessage: voided
        ? 'Al anular la liquidación, sus diezmos quedaron liberados y ya no figuran en ella.'
        : 'Esta liquidación no incluye diezmos.',
      notes: [
        `Liquidación ${detail.number} de ${detail.congregationName}, emitida el ${formatLongDate(detail.settledOn)}. Cubre los diezmos recibidos del ${formatShortDate(detail.coveredFrom)} al ${formatShortDate(detail.coveredTo)}.`,
        ...detail.cashLines.map(cashLineNote),
        ...(voided && detail.voidedAt
          ? [
              `ANULADA el ${formatShortDate(bogotaDateOf(new Date(detail.voidedAt)))}${detail.voidedByName ? ` por ${detail.voidedByName}` : ''}. Motivo: ${detail.voidReason ?? 'no registrado'}.`,
            ]
          : []),
      ],
      signatures,
    });
    return {
      filename: `acta-liquidacion-${fileSlug(detail.number)}.pdf`,
      content,
    };
  }

  /** Comprobante compacto en doble copia (media carta por copia) listo para firma del pastor y tesorería. */
  async voucherPdf(
    tenant: TenantContext,
    id: number,
  ): Promise<{ filename: string; content: Buffer }> {
    const detail = await this.settlements.execute(tenant, id);
    const scope = requireCongregationScope(
      tenant,
      'imprimir el comprobante de liquidación',
    );
    const context = await this.issuer.letterheadAndBranding(scope);
    const content = await this.voucherRenderer.render(detail, context);
    return {
      filename: `comprobante-diezmo-${fileSlug(detail.number)}.pdf`,
      content,
    };
  }

  /** Resumen cronológico anual de todas las liquidaciones emitidas en la vigencia. */
  async annualPdf(
    tenant: TenantContext,
    year: number,
  ): Promise<{ filename: string; content: Buffer }> {
    const scope = requireCongregationScope(
      tenant,
      'exportar el resumen anual de diezmos',
    );
    const records = this.reader ? await this.reader.listByYear(scope, year) : [];
    const signatures = await this.resolveSignatures(scope);
    const sum = <K extends 'grossTithe' | 'nationalShare' | 'localFundShare' | 'pastorNet' | 'contributionCount'>(
      key: K,
    ) => records.reduce((total, row) => total + row[key], 0);
    const grossTotal = sum('grossTithe');
    const nationalTotal = sum('nationalShare');
    const afterNationalTotal = afterNationalBalance(grossTotal, nationalTotal);
    const localTotal = sum('localFundShare');
    const pastorTotal = sum('pastorNet');

    const content = await this.issuer.pdf(scope, {
      title: `Relación anual de liquidación de diezmos · ${year}`,
      subtitle: `${records.length} ${records.length === 1 ? 'liquidación emitida' : 'liquidaciones emitidas'} en la vigencia ${year}`,
      orientation: 'landscape',
      summary: [
        { label: 'Diezmo bruto anual', value: formatMoney(grossTotal) },
        { label: 'Cuota nacional', value: formatMoney(nationalTotal) },
        { label: 'Saldo tras T. Nacional', value: formatMoney(afterNationalTotal) },
        { label: 'Fondo local', value: formatMoney(localTotal) },
        { label: 'Neto del pastor', value: formatMoney(pastorTotal) },
      ],
      columns: [
        { header: 'N° Liq.', weight: 1.5 },
        { header: 'Fecha liq.', weight: 1.2 },
        { header: 'Periodo cubierto', weight: 2.3 },
        { header: 'Aportes', weight: 0.9, align: 'right' },
        { header: 'Diezmo bruto', weight: 1.5, align: 'right' },
        { header: 'T. Nacional', weight: 1.4, align: 'right' },
        { header: 'Saldo neto', weight: 1.4, align: 'right' },
        { header: 'Fondo local', weight: 1.3, align: 'right' },
        { header: 'Neto pastor', weight: 1.5, align: 'right' },
      ],
      rows: records.map(annualPdfRow),
      totals:
        records.length > 0
          ? [
              `Total (${records.length})`,
              '',
              '',
              String(sum('contributionCount')),
              formatMoney(grossTotal),
              formatMoney(nationalTotal),
              formatMoney(afterNationalTotal),
              formatMoney(localTotal),
              formatMoney(pastorTotal),
            ]
          : undefined,
      emptyMessage: `No hay liquidaciones emitidas registradas en ${year}.`,
      notes: [
        'Las liquidaciones anuladas no se incluyen en el consolidado anual vigente.',
      ],
      signatures,
    });
    return {
      filename: `liquidacion-diezmos-${year}.pdf`,
      content,
    };
  }

  /** Exportación en CSV del consolidado anual de liquidaciones emitidas. */
  async annualCsv(
    tenant: TenantContext,
    year: number,
  ): Promise<{ filename: string; content: string }> {
    const scope = requireCongregationScope(
      tenant,
      'exportar el resumen anual de diezmos',
    );
    const records = this.reader ? await this.reader.listByYear(scope, year) : [];
    const content = toCsvDocument(
      [
        'Número',
        'Fecha liquidación',
        'Desde',
        'Hasta',
        'Aportes',
        'Diezmo bruto',
        'Participación nacional',
        'Saldo tras T. Nacional',
        'Fondo local',
        'Neto pastor',
        'Estado',
      ],
      records.map((row) => [
        settlementNumber(row),
        csvDate(row.settledOn),
        csvDate(row.coveredFrom),
        csvDate(row.coveredTo),
        row.contributionCount,
        row.grossTithe,
        row.nationalShare,
        afterNationalBalance(row.grossTithe, row.nationalShare),
        row.localFundShare,
        row.pastorNet,
        row.status,
      ]),
    );
    return {
      filename: `liquidacion-diezmos-${year}.csv`,
      content,
    };
  }

  private async resolveSignatures(scope: TenantScope): Promise<string[]> {
    const sig = await this.issuer.signatories(scope);
    const pastorExtra = sig?.pastorDocument
      ? `C.C. ${sig.pastorDocument}${sig.pastorDocumentPlace ? ` · ${sig.pastorDocumentPlace}` : ''}`
      : undefined;
    return [
      formatSignatureLabel(sig?.treasurerName, 'Tesorero(a)'),
      formatSignatureLabel(sig?.pastorName, 'Pastor(a)', pastorExtra),
      formatSignatureLabel(sig?.fiscalName, 'Fiscal / Revisor'),
    ];
  }
}
