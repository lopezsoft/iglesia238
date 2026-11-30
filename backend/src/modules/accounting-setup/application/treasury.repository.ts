import type { PeriodRecord } from '../../../common/accounting/period-view.js';
import type { Transaction } from '../../../common/persistence/transaction.js';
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

export const TREASURY_REPOSITORY = Symbol('TREASURY_REPOSITORY');

export interface OpeningFundLockSnapshot {
  readonly fundId: number;
  readonly currentAmount: number;
  readonly hasMovementsInYear: boolean;
  readonly hasClosedPeriodsInYear: boolean;
}

export interface TreasuryRepository {
  listAccounts(
    scope: TenantScope,
    year: number,
  ): Promise<TreasuryAccountRowView[]>;
  findAccount(
    scope: TenantScope,
    id: number,
    year: number,
    transaction?: Transaction,
  ): Promise<TreasuryAccountRowView | null>;
  hasAccountName(
    scope: TenantScope,
    name: string,
    excludeId: number | null,
    transaction: Transaction,
  ): Promise<boolean>;
  directiveExists(
    scope: TenantScope,
    directiveId: number,
    transaction: Transaction,
  ): Promise<boolean>;
  createAccount(
    scope: TenantScope,
    data: SaveTreasuryAccountInput,
    transaction: Transaction,
  ): Promise<number>;
  updateAccount(
    scope: TenantScope,
    id: number,
    data: SaveTreasuryAccountInput,
    transaction: Transaction,
  ): Promise<void>;
  deleteAccount(
    scope: TenantScope,
    id: number,
    transaction: Transaction,
  ): Promise<void>;

  getOpeningMatrix(
    scope: TenantScope,
    year: number,
    transaction?: Transaction,
  ): Promise<OpeningBalancesMatrixView>;
  listFundOpeningSnapshots(
    scope: TenantScope,
    year: number,
    fundIds: readonly number[],
    transaction: Transaction,
  ): Promise<ReadonlyMap<number, OpeningFundLockSnapshot>>;
  saveFundOpeningBalances(
    scope: TenantScope,
    year: number,
    entries: ReadonlyArray<{ readonly fundId: number; readonly amount: number }>,
    meta: {
      readonly effectiveOn: string | null;
      readonly actaReference: string | null;
      readonly notes: string | null;
      readonly source: OpeningBalanceSourceValue;
      readonly createdById: number;
    },
    transaction: Transaction,
  ): Promise<void>;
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
      readonly createdById: number;
    },
    transaction: Transaction,
  ): Promise<void>;
  countVisibleFunds(
    scope: TenantScope,
    fundIds: readonly number[],
    transaction: Transaction,
  ): Promise<number>;
  countSedeAccounts(
    scope: TenantScope,
    accountIds: readonly number[],
    transaction: Transaction,
  ): Promise<number>;

  listHandovers(
    scope: TenantScope,
    year: number | null,
  ): Promise<TreasuryHandoverView[]>;
  findHandover(
    scope: TenantScope,
    id: number,
    transaction: Transaction,
  ): Promise<TreasuryHandoverView | null>;
  createHandover(
    scope: TenantScope,
    data: CreateTreasuryHandoverInput & {
      readonly totalFundsOpening: number;
      readonly totalAccountsOpening: number;
      readonly createdById: number;
    },
    transaction: Transaction,
  ): Promise<TreasuryHandoverView>;
  signHandover(
    scope: TenantScope,
    id: number,
    signedAt: Date,
    transaction: Transaction,
  ): Promise<TreasuryHandoverView>;

  listTransfers(
    scope: TenantScope,
    year: number | null,
  ): Promise<InternalTransferView[]>;
  findTransferPeriod(
    scope: TenantScope,
    year: number,
    month: number,
    transaction: Transaction,
  ): Promise<PeriodRecord | null>;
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
      readonly createdById: number;
    },
    transaction: Transaction,
  ): Promise<InternalTransferView>;
  findTransfer(
    scope: TenantScope,
    id: number,
    transaction: Transaction,
  ): Promise<(InternalTransferView & { periodId: number; voucherId: number | null }) | null>;
  voidTransfer(
    scope: TenantScope,
    id: number,
    voucherId: number | null,
    voidedAt: Date,
    voidReason: string,
    transaction: Transaction,
  ): Promise<InternalTransferView>;
}
