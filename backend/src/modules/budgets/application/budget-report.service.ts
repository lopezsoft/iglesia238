import { Injectable } from '@nestjs/common';
import { requireCongregationScope } from '../../../common/accounting/congregation-scope.js';
import { roundMoney } from '../../../common/accounting/accounting-rules.js';
import {
  fileSlug,
  formatMoney,
  formatPercent,
} from '../../../common/reports/report-format.js';
import { ReportIssuer } from '../../../common/reports/report-issuer.js';
import type { ReportRow } from '../../../common/reports/report-pdf.js';
import { formatSignatureLabel } from '../../../common/reports/report-signatories.js';
import type { TenantContext } from '../../../common/tenancy/tenant-context.js';
import type { TenantScope } from '../../../common/tenancy/tenant-scope.js';
import {
  BUDGET_FREQUENCY_MULTIPLIERS,
  type BudgetFrequencyValue,
} from './budget.models.js';
import { GetBudgetOverviewUseCase } from './get-budget-overview.use-case.js';

const FREQUENCY_LABELS: Readonly<Record<BudgetFrequencyValue, string>> = {
  MONTHLY: '×12 Mensual',
  BIMONTHLY: '×6 Bimestral',
  QUARTERLY: '×4 Trimestral',
  SEMIANNUAL: '×2 Semestral',
  ANNUAL: '×1 Anual',
};

/**
 * Emisión oficial en PDF del Balance Presupuestal Consolidado (`BALANCE PRESUPUESTAL`)
 * y el Presupuesto por Comités (`PTO COMITES`), con firmas reales y lema congregacional.
 */
@Injectable()
export class BudgetReportService {
  constructor(
    private readonly overviews: GetBudgetOverviewUseCase,
    private readonly issuer: ReportIssuer,
  ) {}

  async balancePdf(
    tenant: TenantContext,
    year: number,
  ): Promise<{ filename: string; content: Buffer }> {
    const scope = requireCongregationScope(
      tenant,
      'imprimir el balance presupuestal',
    );
    const overview = await this.overviews.execute(tenant, year);
    const { balance, fixed } = overview;
    const { signatures, motto } = await this.signatoriesAndMotto(scope);

    const rows: ReportRow[] = [
      {
        cells: [
          'Ingresos presupuestados y recaudados',
          formatMoney(balance.incomeBudgeted),
          formatMoney(balance.incomeExecuted),
          formatPercent(
            balance.incomeBudgeted > 0
              ? balance.incomeExecuted / balance.incomeBudgeted
              : 0,
          ),
          formatMoney(roundMoney(balance.incomeExecuted - balance.incomeBudgeted)),
        ],
        style: 'strong',
      },
      {
        cells: [
          'Egresos presupuesto fijo',
          formatMoney(balance.fixedExpenseBudgeted),
          formatMoney(balance.fixedExpenseExecuted),
          formatPercent(
            balance.fixedExpenseBudgeted > 0
              ? balance.fixedExpenseExecuted / balance.fixedExpenseBudgeted
              : 0,
          ),
          formatMoney(
            roundMoney(balance.fixedExpenseBudgeted - balance.fixedExpenseExecuted),
          ),
        ],
      },
      {
        cells: [
          'Egresos presupuesto por comités',
          formatMoney(balance.committeeExpenseBudgeted),
          formatMoney(balance.committeeExpenseExecuted),
          formatPercent(
            balance.committeeExpenseBudgeted > 0
              ? balance.committeeExpenseExecuted /
                  balance.committeeExpenseBudgeted
              : 0,
          ),
          formatMoney(
            roundMoney(
              balance.committeeExpenseBudgeted -
                balance.committeeExpenseExecuted,
            ),
          ),
        ],
      },
      {
        cells: [
          'Total egresos (Fijo + Comités)',
          formatMoney(balance.totalExpenseBudgeted),
          formatMoney(balance.totalExpenseExecuted),
          formatPercent(
            balance.totalExpenseBudgeted > 0
              ? balance.totalExpenseExecuted / balance.totalExpenseBudgeted
              : 0,
          ),
          formatMoney(
            roundMoney(
              balance.totalExpenseBudgeted - balance.totalExpenseExecuted,
            ),
          ),
        ],
        style: 'strong',
      },
      ...balance.committees.map((c) => ({
        cells: [
          `Comité · ${c.fundName} (${c.lineCount} ${c.lineCount === 1 ? 'línea' : 'líneas'})`,
          formatMoney(c.budgeted),
          formatMoney(c.executed),
          formatPercent(c.executionPct / 100),
          formatMoney(c.difference),
        ],
      })),
    ];

    const notes: string[] = [];
    if (fixed.incomeIncreaseRate !== null) {
      notes.push(
        `Incremento proyectado en ingresos: ${formatPercent(fixed.incomeIncreaseRate)}.`,
      );
    }
    if (motto) {
      notes.push(motto);
    }

    const content = await this.issuer.pdf(scope, {
      title: `Balance presupuestal · ${year}`,
      subtitle: `${overview.congregationName} · Consolidado fijo y por comités`,
      orientation: 'portrait',
      summary: [
        {
          label: 'Ingresos presupuestados',
          value: formatMoney(balance.incomeBudgeted),
        },
        {
          label: 'Egresos totales',
          value: formatMoney(balance.totalExpenseBudgeted),
        },
        {
          label: 'Balance proyectado',
          value: formatMoney(balance.projectedBalance),
        },
        {
          label: 'Balance real ejecutado',
          value: formatMoney(balance.realBalance),
        },
      ],
      columns: [
        { header: 'Concepto', weight: 3.4 },
        { header: 'Presupuestado', weight: 1.5, align: 'right' },
        { header: 'Real ejecutado', weight: 1.5, align: 'right' },
        { header: '% Ejec.', weight: 1.0, align: 'right' },
        { header: 'Diferencia', weight: 1.5, align: 'right' },
      ],
      rows,
      totals: [
        'Superávit / Déficit neto',
        formatMoney(balance.projectedBalance),
        formatMoney(balance.realBalance),
        '',
        formatMoney(
          roundMoney(balance.realBalance - balance.projectedBalance),
        ),
      ],
      emptyMessage: `No hay presupuesto registrado en ${year}.`,
      notes,
      signatures,
    });

    return {
      filename: `balance-presupuestal-${fileSlug(overview.congregationName)}-${year}.pdf`,
      content,
    };
  }

  async committeesPdf(
    tenant: TenantContext,
    year: number,
  ): Promise<{ filename: string; content: Buffer }> {
    const scope = requireCongregationScope(
      tenant,
      'imprimir el presupuesto por comités',
    );
    const overview = await this.overviews.execute(tenant, year);
    const { committee } = overview;
    const { signatures, motto } = await this.signatoriesAndMotto(scope);

    const rows: ReportRow[] = [];
    for (const group of committee.groups) {
      rows.push({
        cells: [
          group.fundName,
          `${group.lines.length} ${group.lines.length === 1 ? 'rubro' : 'rubros'}`,
          '',
          '',
          '',
          '',
          '',
          '',
        ],
        style: 'strong',
      });
      for (const line of group.lines) {
        const multiplier = BUDGET_FREQUENCY_MULTIPLIERS[line.frequency];
        const periodValue = roundMoney(line.annualAmount / multiplier);
        rows.push({
          cells: [
            line.accountCode,
            line.accountName,
            FREQUENCY_LABELS[line.frequency],
            formatMoney(periodValue),
            formatMoney(line.annualAmount),
            formatMoney(line.executed),
            formatPercent(line.executionPct / 100),
            formatMoney(line.difference),
          ],
        });
      }
      rows.push({
        cells: [
          '',
          `Subtotal ${group.fundName}`,
          '',
          '',
          formatMoney(group.totals.annual),
          formatMoney(group.totals.executed),
          formatPercent(group.totals.executionPct / 100),
          formatMoney(group.totals.difference),
        ],
        style: 'strong',
      });
    }

    const content = await this.issuer.pdf(scope, {
      title: `Presupuesto por comités · ${year}`,
      subtitle: `${overview.congregationName} · ${committee.groups.length} comités`,
      orientation: 'landscape',
      summary: [
        {
          label: 'Total presupuestado',
          value: formatMoney(committee.totals.annual),
        },
        {
          label: 'Real ejecutado',
          value: formatMoney(committee.totals.executed),
        },
        {
          label: '% Ejecución',
          value: formatPercent(committee.totals.executionPct / 100),
        },
        {
          label: 'Disponible / Diferencia',
          value: formatMoney(committee.totals.difference),
        },
      ],
      columns: [
        { header: 'Código', weight: 1.2 },
        { header: 'Rubro / Comité', weight: 2.8 },
        { header: 'Periodicidad', weight: 1.3 },
        { header: 'V. Periodo', weight: 1.2, align: 'right' },
        { header: 'V. Anual', weight: 1.3, align: 'right' },
        { header: 'Ejecutado', weight: 1.3, align: 'right' },
        { header: '%', weight: 0.8, align: 'right' },
        { header: 'Diferencia', weight: 1.3, align: 'right' },
      ],
      rows,
      totals:
        committee.lines.length > 0
          ? [
              '',
              'Total presupuesto por comités',
              '',
              '',
              formatMoney(committee.totals.annual),
              formatMoney(committee.totals.executed),
              formatPercent(committee.totals.executionPct / 100),
              formatMoney(committee.totals.difference),
            ]
          : undefined,
      emptyMessage: `Ningún comité tiene líneas presupuestales en ${year}.`,
      notes: motto ? [motto] : [],
      signatures,
    });

    return {
      filename: `presupuesto-comites-${fileSlug(overview.congregationName)}-${year}.pdf`,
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
        formatSignatureLabel(sig?.treasurerName, 'Tesorero(a)'),
        formatSignatureLabel(sig?.pastorName, 'Pastor(a)', pastorExtra),
        formatSignatureLabel(sig?.fiscalName, 'Fiscal / Revisor'),
      ],
      motto: sig?.motto ?? null,
    };
  }
}
