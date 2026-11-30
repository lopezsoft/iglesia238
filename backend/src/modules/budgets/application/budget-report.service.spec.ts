import { buildReportIssuer } from '../../../../test/support/reports.js';
import { buildTenantContext } from '../../../../test/support/tenants.js';
import { BudgetReportService } from './budget-report.service.js';
import type { BudgetOverview } from './budget.models.js';
import type { GetBudgetOverviewUseCase } from './get-budget-overview.use-case.js';

const OVERVIEW: BudgetOverview = {
  today: '2026-11-30',
  year: 2026,
  years: [2026, 2025],
  expectedPct: 83.3,
  congregationScoped: true,
  congregationName: 'Sede Central',
  fixed: {
    type: 'FIXED',
    budgetId: 1,
    status: 'APPROVED',
    incomeIncreaseRate: 0.1,
    incomeTotals: {
      annual: 12_000_000,
      monthly: 1_000_000,
      executed: 6_000_000,
      executionPct: 50,
      difference: 6_000_000,
    },
    expenseTotals: {
      annual: 6_000_000,
      monthly: 500_000,
      executed: 3_000_000,
      executionPct: 50,
      difference: 3_000_000,
    },
    totals: {
      annual: 18_000_000,
      monthly: 1_500_000,
      executed: 9_000_000,
      executionPct: 50,
      difference: 9_000_000,
    },
    lines: [],
    groups: [],
  },
  committee: {
    type: 'COMMITTEE',
    budgetId: 2,
    status: 'APPROVED',
    incomeIncreaseRate: null,
    incomeTotals: {
      annual: 0,
      monthly: 0,
      executed: 0,
      executionPct: 0,
      difference: 0,
    },
    expenseTotals: {
      annual: 4_000_000,
      monthly: 0,
      executed: 1_000_000,
      executionPct: 25,
      difference: 3_000_000,
    },
    totals: {
      annual: 4_000_000,
      monthly: 0,
      executed: 1_000_000,
      executionPct: 25,
      difference: 3_000_000,
    },
    lines: [
      {
        id: 10,
        budgetId: 2,
        accountId: 5,
        accountCode: '550505',
        accountName: 'Eventos juveniles',
        nature: 'EXPENSE',
        fundId: 3,
        fundName: 'Comité de Jóvenes',
        frequency: 'QUARTERLY',
        monthlyAmount: null,
        annualAmount: 4_000_000,
        executed: 1_000_000,
        executionPct: 25,
        overExecuted: false,
        difference: 3_000_000,
        sharedWith: [],
      },
    ],
    groups: [
      {
        fundId: 3,
        fundName: 'Comité de Jóvenes',
        lines: [
          {
            id: 10,
            budgetId: 2,
            accountId: 5,
            accountCode: '550505',
            accountName: 'Eventos juveniles',
            nature: 'EXPENSE',
            fundId: 3,
            fundName: 'Comité de Jóvenes',
            frequency: 'QUARTERLY',
            monthlyAmount: null,
            annualAmount: 4_000_000,
            executed: 1_000_000,
            executionPct: 25,
            overExecuted: false,
            difference: 3_000_000,
            sharedWith: [],
          },
        ],
        totals: {
          annual: 4_000_000,
          monthly: 0,
          executed: 1_000_000,
          executionPct: 25,
          difference: 3_000_000,
        },
      },
    ],
  },
  balance: {
    incomeBudgeted: 12_000_000,
    incomeExecuted: 6_000_000,
    fixedExpenseBudgeted: 6_000_000,
    fixedExpenseExecuted: 3_000_000,
    committeeExpenseBudgeted: 4_000_000,
    committeeExpenseExecuted: 1_000_000,
    totalExpenseBudgeted: 10_000_000,
    totalExpenseExecuted: 4_000_000,
    projectedBalance: 2_000_000,
    realBalance: 2_000_000,
    committees: [
      {
        fundId: 3,
        fundName: 'Comité de Jóvenes',
        lineCount: 1,
        budgeted: 4_000_000,
        executed: 1_000_000,
        executionPct: 25,
        difference: 3_000_000,
      },
    ],
  },
  accounts: [],
  funds: [],
};

const tenant = buildTenantContext({
  congregationId: 10,
  permissions: ['budgets.manage'],
});

describe('BudgetReportService', () => {
  it('renders consolidated balance PDF with real signatories and motto', async () => {
    const execute = vi.fn().mockResolvedValue(OVERVIEW);
    const printing = buildReportIssuer({
      signatories: {
        pastorName: 'Rev. Álvaro Mendoza',
        pastorDocument: '73.123.456',
        pastorDocumentPlace: 'Cartagena',
        treasurerName: 'Marta Ruiz',
        fiscalName: 'Carlos Díaz',
        motto: 'Año de Fidelidad',
      },
    });
    const service = new BudgetReportService(
      { execute } as unknown as GetBudgetOverviewUseCase,
      printing.issuer,
    );

    const pdf = await service.balancePdf(tenant, 2026);

    expect(pdf.filename).toBe('balance-presupuestal-sede-central-2026.pdf');
    expect(printing.sent().title).toBe('Balance presupuestal · 2026');
    expect(printing.sent().signatures).toEqual([
      'Marta Ruiz\nTesorero(a)',
      'Rev. Álvaro Mendoza\nPastor(a)\nC.C. 73.123.456',
      'Carlos Díaz\nFiscal / Revisor',
    ]);
    expect(printing.sent().notes).toEqual([
      'Incremento proyectado en ingresos: 10 %.',
      'Año de Fidelidad',
    ]);
    // 4 summary rows + 1 committee breakdown row
    expect(printing.sent().rows).toHaveLength(5);
  });

  it('renders committees PDF grouped by committee with periodicity and period value', async () => {
    const execute = vi.fn().mockResolvedValue(OVERVIEW);
    const printing = buildReportIssuer({
      signatories: {
        pastorName: 'Rev. Álvaro Mendoza',
        pastorDocument: '73.123.456',
        pastorDocumentPlace: null,
        treasurerName: 'Marta Ruiz',
        fiscalName: null,
        motto: null,
      },
    });
    const service = new BudgetReportService(
      { execute } as unknown as GetBudgetOverviewUseCase,
      printing.issuer,
    );

    const pdf = await service.committeesPdf(tenant, 2026);

    expect(pdf.filename).toBe('presupuesto-comites-sede-central-2026.pdf');
    expect(printing.sent().orientation).toBe('landscape');
    expect(printing.sent().signatures).toEqual([
      'Marta Ruiz\nTesorero(a)',
      'Rev. Álvaro Mendoza\nPastor(a)\nC.C. 73.123.456',
      'Fiscal / Revisor',
    ]);
    // 1 group header + 1 line row + 1 subtotal row
    expect(printing.sent().rows).toHaveLength(3);
    expect(printing.sent().rows[1].cells[2]).toBe('×4 Trimestral');
  });
});
