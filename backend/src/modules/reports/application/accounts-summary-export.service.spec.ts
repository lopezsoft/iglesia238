import { buildReportIssuer } from '../../../../test/support/reports.js';
import { buildTenantContext } from '../../../../test/support/tenants.js';
import { AccountsSummaryExportService } from './accounts-summary-export.service.js';
import type { GetFinancialReportUseCase } from './get-financial-report.use-case.js';
import type { FinancialReport } from './report.models.js';

const REPORT: FinancialReport = {
  query: {
    from: '2026-01-01',
    to: '2026-12-31',
    fundId: null,
    congregationId: null,
  },
  scopeLabel: 'Sede Central',
  fundLabel: 'Todos los fondos',
  totals: { income: 1_000_000, expense: 400_000, balance: 600_000 },
  previous: {
    from: '2025-01-01',
    to: '2025-12-31',
    income: 0,
    expense: 0,
    balance: 0,
  },
  months: [],
  funds: [],
  accounts: [
    {
      accountId: 10,
      code: '411001',
      name: 'Ofrenda Domingo AM',
      nature: 'INCOME',
      amount: 1_000_000,
    },
    {
      accountId: 20,
      code: '511001',
      name: 'Mantenimiento',
      nature: 'EXPENSE',
      amount: 400_000,
    },
  ],
  accountGroups: [
    {
      groupCode: '4110',
      groupName: 'Ingresos locales',
      nature: 'INCOME',
      total: 1_000_000,
      rows: [
        {
          accountId: 10,
          code: '411001',
          legacyCode: '41',
          name: 'Ofrenda Domingo AM',
          nature: 'INCOME',
          parentCode: '4110',
          parentName: 'Ingresos locales',
          amount: 1_000_000,
        },
      ],
    },
    {
      groupCode: '5110',
      groupName: 'Operación local',
      nature: 'EXPENSE',
      total: 400_000,
      rows: [
        {
          accountId: 20,
          code: '511001',
          legacyCode: '571',
          name: 'Mantenimiento',
          nature: 'EXPENSE',
          parentCode: '5110',
          parentName: 'Operación local',
          amount: 400_000,
        },
      ],
    },
  ],
  zeroAccounts: [
    {
      accountId: 11,
      code: '411002',
      legacyCode: '42',
      name: 'Ofrenda Domingo PM',
      nature: 'INCOME',
      parentCode: '4110',
      parentName: 'Ingresos locales',
      amount: 0,
    },
  ],
  contributionTypes: [],
  contributionsTotal: 0,
  contributionsCount: 0,
  pendingConsolidation: { count: 0, amount: 0 },
  otherIncome: 0,
  congregations: null,
  closedPeriods: 0,
  openPeriods: 1,
};

const tenant = buildTenantContext({
  congregationId: 10,
  permissions: ['reports.read'],
});

describe('AccountsSummaryExportService', () => {
  it('renders grouped PDF with real signatories and optional zero-balance accounts', async () => {
    const execute = vi.fn().mockResolvedValue(REPORT);
    const printing = buildReportIssuer({
      signatories: {
        pastorName: 'Rev. Álvaro Mendoza',
        pastorDocument: '73.123.456',
        pastorDocumentPlace: 'Cartagena',
        treasurerName: 'Marta Ruiz',
        fiscalName: null,
        motto: 'Sal 100:2',
      },
    });
    const service = new AccountsSummaryExportService(
      { execute } as unknown as GetFinancialReportUseCase,
      printing.issuer,
    );

    const withoutZero = await service.pdf(tenant, REPORT.query, false);
    expect(withoutZero.filename).toBe(
      'resumen-cuentas-sede-central-2026-01-01-a-2026-12-31.pdf',
    );
    expect(printing.sent().signatures).toEqual([
      'Marta Ruiz\nTesorero(a)',
      'Rev. Álvaro Mendoza\nPastor(a)\nC.C. 73.123.456',
      'Fiscal / Revisor',
    ]);
    // 2 group headers + 2 account rows + 2 subtotal rows
    expect(printing.sent().rows).toHaveLength(6);

    await service.pdf(tenant, REPORT.query, true);
    // Adds Ofrenda Domingo PM ($0) inside group 4110 on the second render call
    expect(printing.render.mock.calls[1][0].rows).toHaveLength(7);
  });

  it('exports grouped CSV including subtotals and legacyCode', async () => {
    const execute = vi.fn().mockResolvedValue(REPORT);
    const printing = buildReportIssuer();
    const service = new AccountsSummaryExportService(
      { execute } as unknown as GetFinancialReportUseCase,
      printing.issuer,
    );

    const csv = await service.csv(tenant, REPORT.query, true);
    expect(csv.filename).toBe(
      'resumen-cuentas-sede-central-2026-01-01-a-2026-12-31.csv',
    );
    expect(csv.content).toContain(
      'Ingresos;4110 · Ingresos locales;411001;41;Ofrenda Domingo AM;1000000',
    );
    expect(csv.content).toContain(
      'Ingresos;4110 · Ingresos locales;411002;42;Ofrenda Domingo PM;0',
    );
    expect(csv.content).toContain(
      'Ingresos;4110 · Ingresos locales;;;Subtotal Ingresos locales;1000000',
    );
  });
});
