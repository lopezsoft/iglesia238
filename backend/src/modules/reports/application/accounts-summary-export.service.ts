import { Injectable } from '@nestjs/common';
import {
  fromCents,
  toCents,
} from '../../../common/accounting/accounting-rules.js';
import { csvDate, toCsvDocument } from '../../../common/export/csv-document.js';
import {
  fileSlug,
  formatMoney,
  formatShortDate,
} from '../../../common/reports/report-format.js';
import { ReportIssuer } from '../../../common/reports/report-issuer.js';
import type { ReportRow } from '../../../common/reports/report-pdf.js';
import { formatSignatureLabel } from '../../../common/reports/report-signatories.js';
import type { TenantContext } from '../../../common/tenancy/tenant-context.js';
import { TenantScope } from '../../../common/tenancy/tenant-scope.js';
import { GetFinancialReportUseCase } from './get-financial-report.use-case.js';
import type {
  FinancialReport,
  ReportAccountGroup,
  ReportAccountSummaryRow,
  ReportQuery,
} from './report.models.js';

function mergeGroups(
  report: FinancialReport,
  includeZero: boolean,
): ReportAccountGroup[] {
  if (!includeZero || report.zeroAccounts.length === 0) {
    return [...report.accountGroups];
  }

  const map = new Map<
    string,
    {
      groupCode: string;
      groupName: string;
      nature: ReportAccountGroup['nature'];
      rows: ReportAccountSummaryRow[];
    }
  >();

  for (const group of report.accountGroups) {
    map.set(`${group.nature}:${group.groupCode}`, {
      groupCode: group.groupCode,
      groupName: group.groupName,
      nature: group.nature,
      rows: [...group.rows],
    });
  }

  for (const zero of report.zeroAccounts) {
    const groupCode = zero.parentCode ?? (zero.nature === 'INCOME' ? '4' : '5');
    const groupName =
      zero.parentName ?? (zero.nature === 'INCOME' ? 'Ingresos' : 'Egresos');
    const key = `${zero.nature}:${groupCode}`;
    const existing = map.get(key) ?? {
      groupCode,
      groupName,
      nature: zero.nature,
      rows: [],
    };
    existing.rows.push(zero);
    map.set(key, existing);
  }

  return [...map.values()]
    .map((group) => {
      const rows = [...group.rows].sort((a, b) => a.code.localeCompare(b.code));
      return {
        groupCode: group.groupCode,
        groupName: group.groupName,
        nature: group.nature,
        total: fromCents(rows.reduce((sum, row) => sum + toCents(row.amount), 0)),
        rows,
      };
    })
    .sort((a, b) => {
      if (a.nature !== b.nature) {
        return a.nature === 'INCOME' ? -1 : 1;
      }
      return a.groupCode.localeCompare(b.groupCode);
    });
}

/**
 * Exportación oficial del Resumen de Cuentas agrupado por categoría contable
 * (PDF vertical con firmas reales y CSV tabular con códigos cortos opcionales).
 */
@Injectable()
export class AccountsSummaryExportService {
  constructor(
    private readonly getReport: GetFinancialReportUseCase,
    private readonly issuer: ReportIssuer,
  ) {}

  async pdf(
    tenant: TenantContext,
    query: ReportQuery,
    includeZero = false,
  ): Promise<{ filename: string; content: Buffer }> {
    const report = await this.getReport.execute(tenant, query);
    const baseScope = tenant.tenantScope();
    const scope =
      baseScope.congregationId !== null
        ? baseScope
        : query.congregationId !== null
          ? baseScope.forCongregation(query.congregationId)
          : baseScope;

    const sig = await this.issuer.signatories(scope);
    const pastorExtra = sig?.pastorDocument
      ? `C.C. ${sig.pastorDocument}`
      : undefined;
    const signatures = [
      formatSignatureLabel(sig?.treasurerName, 'Tesorero(a)'),
      formatSignatureLabel(sig?.pastorName, 'Pastor(a)', pastorExtra),
      formatSignatureLabel(sig?.fiscalName, 'Fiscal / Revisor'),
    ];

    const groups = mergeGroups(report, includeZero);
    const rows: ReportRow[] = [];

    for (const group of groups) {
      rows.push({
        cells: [
          group.groupCode,
          `${group.nature === 'INCOME' ? 'INGRESOS' : 'EGRESOS'} · ${group.groupName}`,
          '',
          '',
        ],
        style: 'strong',
      });
      for (const account of group.rows) {
        rows.push({
          cells: [
            account.code,
            account.legacyCode ?? '—',
            account.name,
            formatMoney(account.amount),
          ],
          style: account.amount === 0 ? 'muted' : 'normal',
        });
      }
      rows.push({
        cells: [
          '',
          '',
          `Subtotal ${group.groupName}`,
          formatMoney(group.total),
        ],
        style: 'strong',
      });
    }

    const content = await this.issuer.pdf(scope, {
      title: 'Resumen de cuentas',
      subtitle: `${report.scopeLabel} · ${report.fundLabel} · Del ${formatShortDate(report.query.from)} al ${formatShortDate(report.query.to)}`,
      orientation: 'portrait',
      summary: [
        { label: 'Total ingresos', value: formatMoney(report.totals.income) },
        { label: 'Total egresos', value: formatMoney(report.totals.expense) },
        {
          label: 'Resultado del periodo',
          value: formatMoney(report.totals.balance),
        },
      ],
      columns: [
        { header: 'Código', weight: 1.3 },
        { header: 'Cód. corto', weight: 1.0 },
        { header: 'Grupo / Cuenta contable', weight: 3.8 },
        { header: 'Valor', weight: 1.6, align: 'right' },
      ],
      rows,
      totals: [
        '',
        '',
        'Resultado neto (Ingresos − Egresos)',
        formatMoney(report.totals.balance),
      ],
      emptyMessage: includeZero
        ? 'No hay cuentas activas registradas.'
        : 'No hay movimientos contables en el periodo.',
      notes: includeZero
        ? [
            'Incluye cuentas imputables activas sin movimiento ($0) en el periodo seleccionado.',
          ]
        : [],
      signatures,
    });

    return {
      filename: `resumen-cuentas-${fileSlug(report.scopeLabel)}-${report.query.from}-a-${report.query.to}.pdf`,
      content,
    };
  }

  async csv(
    tenant: TenantContext,
    query: ReportQuery,
    includeZero = false,
  ): Promise<{ filename: string; content: string }> {
    const report = await this.getReport.execute(tenant, query);
    const groups = mergeGroups(report, includeZero);
    const rows = groups.flatMap((group) => [
      ...group.rows.map((account) => [
        group.nature === 'INCOME' ? 'Ingresos' : 'Egresos',
        `${group.groupCode} · ${group.groupName}`,
        account.code,
        account.legacyCode ?? '',
        account.name,
        account.amount,
      ]),
      [
        group.nature === 'INCOME' ? 'Ingresos' : 'Egresos',
        `${group.groupCode} · ${group.groupName}`,
        '',
        '',
        `Subtotal ${group.groupName}`,
        group.total,
      ],
    ]);

    const content = toCsvDocument(
      [
        'Naturaleza',
        'Grupo',
        'Código',
        'Código corto',
        'Cuenta',
        `Valor (${csvDate(report.query.from)} al ${csvDate(report.query.to)})`,
      ],
      rows,
    );

    return {
      filename: `resumen-cuentas-${fileSlug(report.scopeLabel)}-${report.query.from}-a-${report.query.to}.csv`,
      content,
    };
  }
}
