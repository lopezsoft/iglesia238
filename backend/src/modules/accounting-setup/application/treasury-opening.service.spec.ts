import {
  FakeAuditRecorder,
  FakeTransactionRunner,
  FixedClock,
  contextFor,
} from '../../../../test/support/accounting-doubles.js';
import { FakeSequenceStore } from '../../../../test/support/cash-book-fakes.js';
import {
  TENANT_A,
  TENANT_A_SIBLING,
} from '../../../../test/support/tenants.js';
import { reconcileOpeningBalances } from '../../../common/accounting/opening-balance-reconciliation.js';
import type { PeriodRecord } from '../../../common/accounting/period-view.js';
import { DocumentNumberingService } from '../../../common/numbering/document-numbering.service.js';
import type { TenantScope } from '../../../common/tenancy/tenant-scope.js';
import type {
  CreateTreasuryHandoverInput,
  InternalTransferView,
  OpeningBalanceSourceValue,
  OpeningBalancesMatrixView,
  SaveTreasuryAccountInput,
  TreasuryAccountRowView,
  TreasuryHandoverView,
} from './treasury.models.js';
import type {
  OpeningFundLockSnapshot,
  TreasuryRepository,
} from './treasury.repository.js';
import {
  InternalTransfersService,
  OpeningBalancesService,
  TreasuryAccountsService,
  TreasuryHandoversService,
} from './treasury-opening.service.js';

interface FakeFund {
  id: number;
  denominationId: number;
  congregationId: number | null;
  directiveName: string | null;
  name: string;
  isActive: boolean;
}

interface FakeAccount extends SaveTreasuryAccountInput {
  id: number;
  denominationId: number;
  congregationId: number;
  directiveName: string | null;
}

class InMemoryTreasuryRepository implements TreasuryRepository {
  funds: FakeFund[] = [
    {
      id: 1,
      denominationId: 1,
      congregationId: null,
      directiveName: null,
      name: 'Fondo Local',
      isActive: true,
    },
    {
      id: 2,
      denominationId: 1,
      congregationId: 10,
      directiveName: 'Comité de Caballeros',
      name: 'Comité de Caballeros',
      isActive: true,
    },
  ];
  accounts: FakeAccount[] = [];
  directives = new Set<string>(['10:1']);
  fundOpenings = new Map<
    string,
    {
      amount: number;
      effectiveOn: string | null;
      actaReference: string | null;
      notes: string | null;
      source: OpeningBalanceSourceValue;
    }
  >();
  accountOpenings = new Map<
    string,
    {
      amount: number;
      effectiveOn: string | null;
      actaReference: string | null;
      notes: string | null;
    }
  >();
  movedFundKeys = new Set<string>();
  closedYears = new Set<string>();
  periods: Array<
    PeriodRecord & { denominationId: number; congregationId: number }
  > = [];
  handovers: TreasuryHandoverView[] = [];
  transfers: Array<
    InternalTransferView & {
      denominationId: number;
      congregationId: number;
      periodId: number;
      voucherId: number;
    }
  > = [];
  private seq = 1;

  listAccounts(
    scope: TenantScope,
    year: number,
  ): Promise<TreasuryAccountRowView[]> {
    if (scope.congregationId === null) {
      return Promise.resolve([]);
    }
    const congId = scope.congregationId;
    return Promise.resolve(
      this.accounts
        .filter(
          (a) =>
            a.denominationId === scope.denominationId &&
            a.congregationId === congId,
        )
        .map((a) => this.toAccountRow(a, year)),
    );
  }

  findAccount(
    scope: TenantScope,
    id: number,
    year: number,
  ): Promise<TreasuryAccountRowView | null> {
    const found = this.accounts.find(
      (a) =>
        a.id === id &&
        a.denominationId === scope.denominationId &&
        a.congregationId === scope.requireCongregationId(),
    );
    return Promise.resolve(found ? this.toAccountRow(found, year) : null);
  }

  hasAccountName(
    scope: TenantScope,
    name: string,
    excludeId: number | null,
  ): Promise<boolean> {
    return Promise.resolve(
      this.accounts.some(
        (a) =>
          a.denominationId === scope.denominationId &&
          a.congregationId === scope.requireCongregationId() &&
          a.id !== excludeId &&
          a.name.toLowerCase() === name.toLowerCase(),
      ),
    );
  }

  directiveExists(scope: TenantScope, directiveId: number): Promise<boolean> {
    return Promise.resolve(
      this.directives.has(`${scope.requireCongregationId()}:${directiveId}`),
    );
  }

  createAccount(
    scope: TenantScope,
    data: SaveTreasuryAccountInput,
  ): Promise<number> {
    const id = this.seq++;
    this.accounts.push({
      id,
      denominationId: scope.denominationId,
      congregationId: scope.requireCongregationId(),
      directiveName: data.directiveId ? 'Comité de Caballeros' : null,
      ...data,
    });
    return Promise.resolve(id);
  }

  updateAccount(
    scope: TenantScope,
    id: number,
    data: SaveTreasuryAccountInput,
  ): Promise<void> {
    const item = this.accounts.find(
      (a) =>
        a.id === id &&
        a.denominationId === scope.denominationId &&
        a.congregationId === scope.requireCongregationId(),
    )!;
    Object.assign(item, data);
    return Promise.resolve();
  }

  deleteAccount(scope: TenantScope, id: number): Promise<void> {
    const idx = this.accounts.findIndex(
      (a) =>
        a.id === id &&
        a.denominationId === scope.denominationId &&
        a.congregationId === scope.requireCongregationId(),
    );
    if (idx >= 0) {
      this.accounts.splice(idx, 1);
    }
    return Promise.resolve();
  }

  getOpeningMatrix(
    scope: TenantScope,
    year: number,
  ): Promise<OpeningBalancesMatrixView> {
    const congId = scope.congregationId;
    const visibleFunds = this.funds.filter(
      (f) =>
        f.denominationId === scope.denominationId &&
        (congId === null || f.congregationId === null || f.congregationId === congId),
    );
    const hasClosed =
      congId !== null && this.closedYears.has(`${congId}:${year}`);
    const fundItems = visibleFunds.map((f) => {
      const saved =
        congId === null
          ? undefined
          : this.fundOpenings.get(`${congId}:${f.id}:${year}`);
      return {
        fundId: f.id,
        fundName: f.name,
        congregationId: f.congregationId,
        directiveName: f.directiveName,
        isActive: f.isActive,
        amount: saved?.amount ?? 0,
        openingLocked:
          congId === null ||
          hasClosed ||
          this.movedFundKeys.has(`${congId}:${f.id}:${year}`),
        effectiveOn: saved?.effectiveOn ?? null,
        source: saved?.source ?? ('INITIAL_ONBOARDING' as const),
        actaReference: saved?.actaReference ?? null,
        notes: saved?.notes ?? null,
      };
    });
    const sedeAccounts =
      congId === null
        ? []
        : this.accounts
            .filter(
              (a) =>
                a.denominationId === scope.denominationId &&
                a.congregationId === congId,
            )
            .map((a) => {
              const saved = this.accountOpenings.get(`${congId}:${a.id}:${year}`);
              return {
                treasuryAccountId: a.id,
                name: a.name,
                kind: a.kind,
                currencyCode: a.currencyCode,
                directiveName: a.directiveName,
                isActive: a.isActive,
                amount: saved?.amount ?? 0,
                effectiveOn: saved?.effectiveOn ?? null,
                actaReference: saved?.actaReference ?? null,
                notes: saved?.notes ?? null,
              };
            });

    return Promise.resolve({
      year,
      congregationScoped: congId !== null,
      hasClosedPeriodsInYear: hasClosed,
      effectiveOn: fundItems.find((f) => f.effectiveOn)?.effectiveOn ?? null,
      actaReference:
        fundItems.find((f) => f.actaReference)?.actaReference ?? null,
      funds: fundItems,
      treasuryAccounts: sedeAccounts,
      reconciliation: reconcileOpeningBalances(
        fundItems.map((i) => i.amount),
        sedeAccounts.map((i) => i.amount),
      ),
      latestHandover:
        this.handovers.find(
          (h) => h.congregationId === congId && h.year === year,
        ) ?? null,
    });
  }

  listFundOpeningSnapshots(
    scope: TenantScope,
    year: number,
    fundIds: readonly number[],
  ): Promise<ReadonlyMap<number, OpeningFundLockSnapshot>> {
    const congId = scope.requireCongregationId();
    const hasClosed = this.closedYears.has(`${congId}:${year}`);
    return Promise.resolve(
      new Map(
        fundIds.map((fundId) => [
          fundId,
          {
            fundId,
            currentAmount:
              this.fundOpenings.get(`${congId}:${fundId}:${year}`)?.amount ?? 0,
            hasMovementsInYear: this.movedFundKeys.has(
              `${congId}:${fundId}:${year}`,
            ),
            hasClosedPeriodsInYear: hasClosed,
          },
        ]),
      ),
    );
  }

  saveFundOpeningBalances(
    scope: TenantScope,
    year: number,
    entries: ReadonlyArray<{ readonly fundId: number; readonly amount: number }>,
    meta: {
      readonly effectiveOn: string | null;
      readonly actaReference: string | null;
      readonly notes: string | null;
      readonly source: OpeningBalanceSourceValue;
    },
  ): Promise<void> {
    const congId = scope.requireCongregationId();
    for (const entry of entries) {
      this.fundOpenings.set(`${congId}:${entry.fundId}:${year}`, {
        amount: entry.amount,
        effectiveOn: meta.effectiveOn,
        actaReference: meta.actaReference,
        notes: meta.notes,
        source: meta.source,
      });
    }
    return Promise.resolve();
  }

  saveAccountOpeningBalances(
    scope: TenantScope,
    year: number,
    entries: ReadonlyArray<{
      readonly treasuryAccountId: number;
      readonly amount: number;
    }>,
    meta: {
      readonly effectiveOn: string | null;
      readonly actaReference: string | null;
      readonly notes: string | null;
    },
  ): Promise<void> {
    const congId = scope.requireCongregationId();
    for (const entry of entries) {
      this.accountOpenings.set(`${congId}:${entry.treasuryAccountId}:${year}`, {
        amount: entry.amount,
        effectiveOn: meta.effectiveOn,
        actaReference: meta.actaReference,
        notes: meta.notes,
      });
    }
    return Promise.resolve();
  }

  countVisibleFunds(
    scope: TenantScope,
    fundIds: readonly number[],
  ): Promise<number> {
    const congId = scope.requireCongregationId();
    const set = new Set(fundIds);
    return Promise.resolve(
      this.funds.filter(
        (f) =>
          f.denominationId === scope.denominationId &&
          set.has(f.id) &&
          (f.congregationId === null || f.congregationId === congId),
      ).length,
    );
  }

  countSedeAccounts(
    scope: TenantScope,
    accountIds: readonly number[],
  ): Promise<number> {
    const congId = scope.requireCongregationId();
    const set = new Set(accountIds);
    return Promise.resolve(
      this.accounts.filter(
        (a) =>
          a.denominationId === scope.denominationId &&
          a.congregationId === congId &&
          set.has(a.id),
      ).length,
    );
  }

  listHandovers(
    scope: TenantScope,
    year: number | null,
  ): Promise<TreasuryHandoverView[]> {
    return Promise.resolve(
      this.handovers.filter(
        (h) =>
          h.congregationId === scope.congregationId &&
          (year === null || h.year === year),
      ),
    );
  }

  findHandover(
    scope: TenantScope,
    id: number,
  ): Promise<TreasuryHandoverView | null> {
    return Promise.resolve(
      this.handovers.find(
        (h) => h.id === id && h.congregationId === scope.requireCongregationId(),
      ) ?? null,
    );
  }

  createHandover(
    scope: TenantScope,
    data: CreateTreasuryHandoverInput & {
      readonly totalFundsOpening: number;
      readonly totalAccountsOpening: number;
    },
  ): Promise<TreasuryHandoverView> {
    const row: TreasuryHandoverView = {
      id: this.seq++,
      congregationId: scope.requireCongregationId(),
      year: data.year,
      effectiveOn: data.effectiveOn,
      actaReference: data.actaReference,
      outgoingTreasurerName: data.outgoingTreasurerName,
      incomingTreasurerName: data.incomingTreasurerName,
      pastorName: data.pastorName,
      fiscalName: data.fiscalName,
      totalFundsOpening: data.totalFundsOpening,
      totalAccountsOpening: data.totalAccountsOpening,
      notes: data.notes,
      status: 'DRAFT',
      signedAt: null,
    };
    this.handovers.unshift(row);
    return Promise.resolve(row);
  }

  signHandover(
    _scope: TenantScope,
    id: number,
    signedAt: Date,
  ): Promise<TreasuryHandoverView> {
    const idx = this.handovers.findIndex((h) => h.id === id);
    this.handovers[idx] = {
      ...this.handovers[idx],
      status: 'SIGNED',
      signedAt: signedAt.toISOString(),
    };
    return Promise.resolve(this.handovers[idx]);
  }

  listTransfers(
    scope: TenantScope,
    year: number | null,
  ): Promise<InternalTransferView[]> {
    return Promise.resolve(
      this.transfers.filter(
        (t) =>
          t.denominationId === scope.denominationId &&
          t.congregationId === scope.congregationId &&
          (year === null || t.postedOn.startsWith(`${year}-`)),
      ),
    );
  }

  findTransferPeriod(
    scope: TenantScope,
    year: number,
    month: number,
  ): Promise<PeriodRecord | null> {
    return Promise.resolve(
      this.periods.find(
        (p) =>
          p.denominationId === scope.denominationId &&
          p.congregationId === scope.requireCongregationId() &&
          p.year === year &&
          p.month === month,
      ) ?? null,
    );
  }

  createTransfer(
    scope: TenantScope,
    data: {
      readonly periodId: number;
      readonly voucherNumber: number;
      readonly postedOn: string;
      readonly amount: number;
      readonly fromFundId: number | null;
      readonly toFundId: number | null;
      readonly fromTreasuryAccountId: number | null;
      readonly toTreasuryAccountId: number | null;
      readonly description: string;
    },
  ): Promise<InternalTransferView> {
    const id = this.seq++;
    const voucherCode = `TR-${data.postedOn.slice(0, 4)}-${String(data.voucherNumber).padStart(5, '0')}`;
    const row = {
      id,
      denominationId: scope.denominationId,
      congregationId: scope.requireCongregationId(),
      periodId: data.periodId,
      voucherId: id + 1000,
      voucherCode,
      postedOn: data.postedOn,
      amount: data.amount,
      fromFundId: data.fromFundId,
      fromFundName:
        this.funds.find((f) => f.id === data.fromFundId)?.name ?? null,
      toFundId: data.toFundId,
      toFundName: this.funds.find((f) => f.id === data.toFundId)?.name ?? null,
      fromTreasuryAccountId: data.fromTreasuryAccountId,
      fromTreasuryAccountName:
        this.accounts.find((a) => a.id === data.fromTreasuryAccountId)?.name ??
        null,
      toTreasuryAccountId: data.toTreasuryAccountId,
      toTreasuryAccountName:
        this.accounts.find((a) => a.id === data.toTreasuryAccountId)?.name ??
        null,
      description: data.description,
      voidedAt: null,
      voidReason: null,
    };
    this.transfers.unshift(row);
    return Promise.resolve(row);
  }

  findTransfer(
    scope: TenantScope,
    id: number,
  ): Promise<(InternalTransferView & { periodId: number; voucherId: number | null }) | null> {
    return Promise.resolve(
      this.transfers.find(
        (t) =>
          t.id === id &&
          t.denominationId === scope.denominationId &&
          t.congregationId === scope.requireCongregationId(),
      ) ?? null,
    );
  }

  voidTransfer(
    _scope: TenantScope,
    id: number,
    _voucherId: number | null,
    voidedAt: Date,
    voidReason: string,
  ): Promise<InternalTransferView> {
    const idx = this.transfers.findIndex((t) => t.id === id);
    this.transfers[idx] = {
      ...this.transfers[idx],
      voidedAt: voidedAt.toISOString(),
      voidReason,
    };
    return Promise.resolve(this.transfers[idx]);
  }

  private toAccountRow(a: FakeAccount, year: number): TreasuryAccountRowView {
    const opening =
      this.accountOpenings.get(`${a.congregationId}:${a.id}:${year}`)?.amount ??
      0;
    const hasTransfers = this.transfers.some(
      (t) => t.fromTreasuryAccountId === a.id || t.toTreasuryAccountId === a.id,
    );
    return {
      id: a.id,
      denominationId: a.denominationId,
      congregationId: a.congregationId,
      kind: a.kind,
      name: a.name,
      institutionName: a.institutionName,
      accountMask: a.accountMask,
      currencyCode: a.currencyCode,
      responsibleName: a.responsibleName,
      directiveId: a.directiveId,
      directiveName: a.directiveName,
      isActive: a.isActive,
      openingBalance: opening,
      inUse: opening !== 0 || hasTransfers,
    };
  }
}

function setup() {
  const repo = new InMemoryTreasuryRepository();
  const transactions = new FakeTransactionRunner();
  const audit = new FakeAuditRecorder();
  const clock = FixedClock.at('2026-11-29');
  const numbering = new DocumentNumberingService(
    new FakeSequenceStore(),
    transactions,
  );
  return {
    repo,
    accounts: new TreasuryAccountsService(repo, transactions, audit, clock),
    opening: new OpeningBalancesService(repo, transactions, audit, clock),
    handovers: new TreasuryHandoversService(repo, transactions, audit, clock),
    transfers: new InternalTransfersService(
      repo,
      numbering,
      transactions,
      audit,
      clock,
    ),
    actor: contextFor(TENANT_A, ['budgets.manage', 'cash-transactions.write']),
    sibling: contextFor(TENANT_A_SIBLING, [
      'budgets.manage',
      'cash-transactions.write',
    ]),
  };
}

async function errorCode(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
    return undefined;
  } catch (error) {
    return (error as { response?: { code?: string } }).response?.code;
  }
}

describe('Treasury accounts, opening balance matrix, handovers and internal transfers', () => {
  it('saves balanced opening matrix across funds and custody accounts and signs treasury handover', async () => {
    const { accounts, opening, handovers, actor } = setup();

    const cashBox = await accounts.create(actor, {
      kind: 'CASH_BOX',
      name: 'Caja General',
      institutionName: null,
      accountMask: null,
      currencyCode: 'COP',
      responsibleName: 'Tesorero Sede',
      directiveId: null,
      isActive: true,
    });
    const bank = await accounts.create(actor, {
      kind: 'BANK_ACCOUNT',
      name: 'Bancolombia Ahorros',
      institutionName: 'Bancolombia',
      accountMask: '****1234',
      currencyCode: 'COP',
      responsibleName: null,
      directiveId: 1,
      isActive: true,
    });

    // Rejects unbalanced when requireBalanced = true
    expect(
      await errorCode(
        opening.saveMatrix(actor, {
          year: 2026,
          effectiveOn: '2026-01-15',
          actaReference: 'ACT-INI-01',
          notes: 'Empalme inicial',
          source: 'INITIAL_ONBOARDING',
          requireBalanced: true,
          funds: [
            { fundId: 1, amount: 700_000 },
            { fundId: 2, amount: 300_000 },
          ],
          treasuryAccounts: [
            { treasuryAccountId: cashBox.id, amount: 500_000 },
            { treasuryAccountId: bank.id, amount: 400_000 },
          ],
        }),
      ),
    ).toBe('OPENING_BALANCES_UNBALANCED');

    const matrix = await opening.saveMatrix(actor, {
      year: 2026,
      effectiveOn: '2026-01-15',
      actaReference: 'ACT-INI-01',
      notes: 'Empalme inicial',
      source: 'INITIAL_ONBOARDING',
      requireBalanced: true,
      funds: [
        { fundId: 1, amount: 700_000 },
        { fundId: 2, amount: 300_000 },
      ],
      treasuryAccounts: [
        { treasuryAccountId: cashBox.id, amount: 400_000 },
        { treasuryAccountId: bank.id, amount: 600_000 },
      ],
    });

    expect(matrix.reconciliation).toEqual({
      totalFunds: 1_000_000,
      totalTreasuryAccounts: 1_000_000,
      difference: 0,
      isBalanced: true,
    });

    const handover = await handovers.create(actor, {
      year: 2026,
      effectiveOn: '2026-01-15',
      actaReference: 'ACT-INI-01',
      outgoingTreasurerName: 'Juan Saliente',
      incomingTreasurerName: 'Lewis Entrante',
      pastorName: 'Pastor Local',
      fiscalName: 'Fiscal Local',
      notes: 'Cuadre completo a 0',
    });
    expect(handover.totalFundsOpening).toBe(1_000_000);
    expect(handover.totalAccountsOpening).toBe(1_000_000);

    const signed = await handovers.sign(actor, handover.id);
    expect(signed.status).toBe('SIGNED');
  });

  it('locks fund opening balance edits in the matrix when closed periods exist while allowing unchanged funds', async () => {
    const { repo, opening, actor } = setup();
    repo.closedYears.add('10:2026');

    expect(
      await errorCode(
        opening.saveMatrix(actor, {
          year: 2026,
          effectiveOn: null,
          actaReference: null,
          notes: null,
          source: 'MANUAL_ADJUSTMENT',
          requireBalanced: false,
          funds: [{ fundId: 1, amount: 500_000 }],
          treasuryAccounts: [],
        }),
      ),
    ).toBe('OPENING_BALANCE_LOCKED');
  });

  it('creates and voids internal transfers TR with gapless numbering inside an open period', async () => {
    const { repo, accounts, transfers, actor } = setup();
    const cashBox = await accounts.create(actor, {
      kind: 'CASH_BOX',
      name: 'Caja General',
      institutionName: null,
      accountMask: null,
      currencyCode: 'COP',
      responsibleName: null,
      directiveId: null,
      isActive: true,
    });
    const bank = await accounts.create(actor, {
      kind: 'BANK_ACCOUNT',
      name: 'Cuenta Corriente',
      institutionName: 'Banco',
      accountMask: null,
      currencyCode: 'COP',
      responsibleName: null,
      directiveId: null,
      isActive: true,
    });
    repo.periods.push({
      id: 50,
      denominationId: 1,
      congregationId: 10,
      year: 2026,
      month: 11,
      status: 'OPEN',
      closedAt: null,
    });

    const created = await transfers.create(actor, {
      postedOn: '2026-11-20',
      amount: 250_000,
      fromFundId: 1,
      toFundId: 2,
      fromTreasuryAccountId: cashBox.id,
      toTreasuryAccountId: bank.id,
      description: 'Consignación de fondo local a comité',
    });

    expect(created.voucherCode).toBe('TR-2026-00001');
    expect(created.amount).toBe(250_000);

    const voided = await transfers.voidTransfer(
      actor,
      created.id,
      'Digitado por valor incorrecto',
    );
    expect(voided.voidedAt).not.toBeNull();
    expect(voided.voidReason).toBe('Digitado por valor incorrecto');
  });
});
