import {
  Account,
  AccountNature,
  ContributionCategory,
  ContributionType,
  Fund,
  PeriodOption,
  PeriodStatus,
} from '../../data/accounting.models';

/**
 * Tithe settlement percentages in force from a date. They are entered by the denomination:
 * the app never proposes a value. Rates are fractions between 0 and 1 (0.21 is 21 %).
 */
export interface TitheRuleRow {
  readonly id: number;
  readonly denominationId: number;
  /** 'YYYY-MM-DD'. */
  readonly effectiveFrom: string;
  readonly nationalShareRate: number;
  readonly localFundRate: number;
  /** The rule that applies today. */
  readonly inForce: boolean;
  /** Settlements were issued under it: it cannot be edited nor deleted. */
  readonly inUse: boolean;
}

export interface SetupOverview {
  /** Today in Bogota ('YYYY-MM-DD'), as the server sees it. */
  readonly today: string;
  readonly year: number;
  readonly activeFunds: number;
  readonly totalFunds: number;
  /** Opening balance of the active funds in the sede (or all sedes when denomination-wide). */
  readonly openingTotal: number;
  /** Period containing today in the sede; null when denomination-wide or not created. */
  readonly currentPeriod: PeriodOption | null;
  /** False when acting on "Toda la denominación": opening balances are read-only. */
  readonly congregationScoped: boolean;
  readonly scopeLabel: string;
  /** Periods the sede has; null when denomination-wide. */
  readonly periodsCount: number | null;
  /** Rule in force today; null while the denomination has not entered its percentages. */
  readonly titheRule: TitheRuleRow | null;
}

export interface FundRow extends Fund {
  /** Null when denomination-wide; populated when local to a congregation. */
  readonly congregationId: number | null;
  readonly directiveId: number | null;
  readonly directiveName: string | null;
  /** Opening balance of the year in the sede, or the sum of every sede when denomination-wide. */
  readonly openingBalance: number;
  /** True when the sede already has cash lines of this fund in the year (balance locked). */
  readonly openingLocked: boolean;
  /** True when the fund has movements, budget lines or default accounts (it cannot be deleted). */
  readonly inUse: boolean;
}

export interface AccountRow extends Account {
  readonly depth: number;
  readonly hasChildren: boolean;
  readonly hasMovements: boolean;
  readonly linkedTypes: number;
  readonly defaultFundName: string | null;
}

export interface ContributionTypeRow extends ContributionType {
  readonly accountCode: string;
  readonly accountName: string;
  readonly contributionCount: number;
}

/** Accounting period of the active sede. */
export interface PeriodRow {
  readonly id: number;
  readonly year: number;
  readonly month: number;
  readonly status: PeriodStatus;
  /** "Noviembre 2026". */
  readonly label: string;
  readonly closedAt: string | null;
  readonly from: string;
  readonly to: string;
}

export interface SaveFundCommand {
  readonly id: number | null;
  readonly name: string;
  readonly isActive: boolean;
  /** Null keeps the current opening balance (required when denomination-wide). */
  readonly openingBalance: number | null;
}

export interface SaveAccountCommand {
  readonly id: number | null;
  readonly parentId: number | null;
  readonly code: string;
  readonly legacyCode?: string | null;
  readonly name: string;
  readonly nature: AccountNature;
  readonly isPostable: boolean;
  readonly defaultFundId: number | null;
}

export interface SaveContributionTypeCommand {
  readonly id: number | null;
  readonly code: string;
  readonly name: string;
  readonly category: ContributionCategory;
  readonly accountId: number;
}

export interface OpenPeriodCommand {
  readonly year: number;
  readonly month: number;
}

export interface SaveTitheRuleCommand {
  /** Null creates a rule. */
  readonly id: number | null;
  readonly effectiveFrom: string;
  readonly nationalShareRate: number;
  readonly localFundRate: number;
}

// ---------------------------------------------------------------------------------------------
// Custody accounts, opening balances reconciliation, treasury handovers & internal transfers

export type TreasuryAccountKind = 'CASH_BOX' | 'PETTY_CASH' | 'BANK_ACCOUNT' | 'DIGITAL_WALLET';

export type OpeningBalanceSource =
  | 'INITIAL_ONBOARDING'
  | 'YEAR_END_CARRYOVER'
  | 'DIRECTIVE_HANDOVER'
  | 'MANUAL_ADJUSTMENT';

export const TREASURY_ACCOUNT_KIND_LABELS: Readonly<Record<TreasuryAccountKind, string>> = {
  CASH_BOX: 'Caja general / física',
  PETTY_CASH: 'Caja menor',
  BANK_ACCOUNT: 'Cuenta bancaria',
  DIGITAL_WALLET: 'Billetera digital',
};

export const OPENING_BALANCE_SOURCE_LABELS: Readonly<Record<OpeningBalanceSource, string>> = {
  INITIAL_ONBOARDING: 'Inventario inicial al adoptar la app',
  YEAR_END_CARRYOVER: 'Cierre de año / arrastre',
  DIRECTIVE_HANDOVER: 'Entrega / empalme de tesorería',
  MANUAL_ADJUSTMENT: 'Ajuste inicial',
};

export interface DirectiveOption {
  readonly id: number;
  readonly name: string;
  readonly kind: string;
}

export interface TreasuryAccountRow {
  readonly id: number;
  readonly denominationId: number;
  readonly congregationId: number;
  readonly kind: TreasuryAccountKind;
  readonly name: string;
  readonly institutionName: string | null;
  readonly accountMask: string | null;
  readonly currencyCode: string;
  readonly responsibleName: string | null;
  readonly directiveId: number | null;
  readonly directiveName: string | null;
  readonly isActive: boolean;
  readonly openingBalance: number;
  readonly inUse: boolean;
}

export interface SaveTreasuryAccountCommand {
  readonly id: number | null;
  readonly kind: TreasuryAccountKind;
  readonly name: string;
  readonly institutionName: string | null;
  readonly accountMask: string | null;
  readonly currencyCode: string;
  readonly responsibleName: string | null;
  readonly directiveId: number | null;
  readonly isActive: boolean;
}

export interface OpeningBalanceFundItem {
  readonly fundId: number;
  readonly fundName: string;
  readonly congregationId: number | null;
  readonly directiveName: string | null;
  readonly isActive: boolean;
  readonly amount: number;
  readonly openingLocked: boolean;
  readonly effectiveOn: string | null;
  readonly source: OpeningBalanceSource;
  readonly actaReference: string | null;
  readonly notes: string | null;
}

export interface OpeningBalanceAccountItem {
  readonly treasuryAccountId: number;
  readonly name: string;
  readonly kind: TreasuryAccountKind;
  readonly currencyCode: string;
  readonly directiveName: string | null;
  readonly isActive: boolean;
  readonly amount: number;
  readonly effectiveOn: string | null;
  readonly actaReference: string | null;
  readonly notes: string | null;
}

export interface OpeningReconciliation {
  readonly totalFunds: number;
  readonly totalTreasuryAccounts: number;
  readonly difference: number;
  readonly isBalanced: boolean;
}

export interface TreasuryHandoverRow {
  readonly id: number;
  readonly congregationId: number;
  readonly year: number;
  readonly effectiveOn: string;
  readonly actaReference: string | null;
  readonly outgoingTreasurerName: string;
  readonly incomingTreasurerName: string;
  readonly pastorName: string | null;
  readonly fiscalName: string | null;
  readonly totalFundsOpening: number;
  readonly totalAccountsOpening: number;
  readonly notes: string | null;
  readonly status: 'DRAFT' | 'SIGNED';
  readonly signedAt: string | null;
}

export interface OpeningBalancesMatrix {
  readonly year: number;
  readonly congregationScoped: boolean;
  readonly hasClosedPeriodsInYear: boolean;
  readonly effectiveOn: string | null;
  readonly actaReference: string | null;
  readonly funds: readonly OpeningBalanceFundItem[];
  readonly treasuryAccounts: readonly OpeningBalanceAccountItem[];
  readonly reconciliation: OpeningReconciliation;
  readonly latestHandover: TreasuryHandoverRow | null;
}

export interface SaveOpeningBalancesCommand {
  readonly year: number;
  readonly effectiveOn: string | null;
  readonly actaReference: string | null;
  readonly notes: string | null;
  readonly source: OpeningBalanceSource;
  readonly requireBalanced: boolean;
  readonly funds: ReadonlyArray<{ readonly fundId: number; readonly amount: number }>;
  readonly treasuryAccounts: ReadonlyArray<{ readonly treasuryAccountId: number; readonly amount: number }>;
}

export interface CreateTreasuryHandoverCommand {
  readonly year: number;
  readonly effectiveOn: string;
  readonly actaReference: string | null;
  readonly outgoingTreasurerName: string;
  readonly incomingTreasurerName: string;
  readonly pastorName: string | null;
  readonly fiscalName: string | null;
  readonly notes: string | null;
}

export interface InternalTransferRow {
  readonly id: number;
  readonly voucherCode: string;
  readonly postedOn: string;
  readonly amount: number;
  readonly fromFundId: number | null;
  readonly fromFundName: string | null;
  readonly toFundId: number | null;
  readonly toFundName: string | null;
  readonly fromTreasuryAccountId: number | null;
  readonly fromTreasuryAccountName: string | null;
  readonly toTreasuryAccountId: number | null;
  readonly toTreasuryAccountName: string | null;
  readonly description: string;
  readonly voidedAt: string | null;
  readonly voidReason: string | null;
}

export interface CreateInternalTransferCommand {
  readonly postedOn: string;
  readonly amount: number;
  readonly fromFundId: number | null;
  readonly toFundId: number | null;
  readonly fromTreasuryAccountId: number | null;
  readonly toTreasuryAccountId: number | null;
  readonly description: string;
}

export interface TreasuryProfileValues {
  readonly pastorName: string | null;
  readonly pastorDocument: string | null;
  readonly pastorDocumentPlace: string | null;
  readonly treasurerName: string | null;
  readonly fiscalName: string | null;
  readonly motto: string | null;
}

export interface TreasuryProfileView extends TreasuryProfileValues {
  readonly congregationId: number;
  readonly resolved: TreasuryProfileValues;
}

export type SaveTreasuryProfileCommand = TreasuryProfileValues;

export interface ApplyStandardCatalogResult {
  readonly createdFunds: number;
  readonly skippedFunds: number;
  readonly createdAccounts: number;
  readonly updatedAccounts?: number;
  readonly skippedAccounts: number;
  readonly createdContributionTypes: number;
  readonly skippedContributionTypes: number;
}
