import type { OpeningReconciliationResult } from '../../../common/accounting/opening-balance-reconciliation.js';

export type TreasuryAccountKindValue =
  | 'CASH_BOX'
  | 'PETTY_CASH'
  | 'BANK_ACCOUNT'
  | 'DIGITAL_WALLET';

export type OpeningBalanceSourceValue =
  | 'INITIAL_ONBOARDING'
  | 'YEAR_END_CARRYOVER'
  | 'DIRECTIVE_HANDOVER'
  | 'MANUAL_ADJUSTMENT';

export const TREASURY_ACCOUNT_KINDS: readonly TreasuryAccountKindValue[] = [
  'CASH_BOX',
  'PETTY_CASH',
  'BANK_ACCOUNT',
  'DIGITAL_WALLET',
];

export const OPENING_BALANCE_SOURCES: readonly OpeningBalanceSourceValue[] = [
  'INITIAL_ONBOARDING',
  'YEAR_END_CARRYOVER',
  'DIRECTIVE_HANDOVER',
  'MANUAL_ADJUSTMENT',
];

export interface TreasuryAccountRowView {
  readonly id: number;
  readonly denominationId: number;
  readonly congregationId: number;
  readonly kind: TreasuryAccountKindValue;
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

export interface SaveTreasuryAccountInput {
  readonly kind: TreasuryAccountKindValue;
  readonly name: string;
  readonly institutionName: string | null;
  readonly accountMask: string | null;
  readonly currencyCode: string;
  readonly responsibleName: string | null;
  readonly directiveId: number | null;
  readonly isActive: boolean;
}

export interface OpeningBalanceFundItemView {
  readonly fundId: number;
  readonly fundName: string;
  readonly congregationId: number | null;
  readonly directiveName: string | null;
  readonly isActive: boolean;
  readonly amount: number;
  readonly openingLocked: boolean;
  readonly effectiveOn: string | null;
  readonly source: OpeningBalanceSourceValue;
  readonly actaReference: string | null;
  readonly notes: string | null;
}

export interface OpeningBalanceAccountItemView {
  readonly treasuryAccountId: number;
  readonly name: string;
  readonly kind: TreasuryAccountKindValue;
  readonly currencyCode: string;
  readonly directiveName: string | null;
  readonly isActive: boolean;
  readonly amount: number;
  readonly effectiveOn: string | null;
  readonly actaReference: string | null;
  readonly notes: string | null;
}

export interface TreasuryHandoverView {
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

export interface OpeningBalancesMatrixView {
  readonly year: number;
  readonly congregationScoped: boolean;
  readonly hasClosedPeriodsInYear: boolean;
  readonly effectiveOn: string | null;
  readonly actaReference: string | null;
  readonly funds: readonly OpeningBalanceFundItemView[];
  readonly treasuryAccounts: readonly OpeningBalanceAccountItemView[];
  readonly reconciliation: OpeningReconciliationResult;
  readonly latestHandover: TreasuryHandoverView | null;
}

export interface SaveOpeningBalancesInput {
  readonly year: number;
  readonly effectiveOn: string | null;
  readonly actaReference: string | null;
  readonly notes: string | null;
  readonly source: OpeningBalanceSourceValue;
  readonly requireBalanced: boolean;
  readonly funds: ReadonlyArray<{ readonly fundId: number; readonly amount: number }>;
  readonly treasuryAccounts: ReadonlyArray<{
    readonly treasuryAccountId: number;
    readonly amount: number;
  }>;
}

export interface CreateTreasuryHandoverInput {
  readonly year: number;
  readonly effectiveOn: string;
  readonly actaReference: string | null;
  readonly outgoingTreasurerName: string;
  readonly incomingTreasurerName: string;
  readonly pastorName: string | null;
  readonly fiscalName: string | null;
  readonly notes: string | null;
}

export interface InternalTransferView {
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

export interface CreateInternalTransferInput {
  readonly postedOn: string;
  readonly amount: number;
  readonly fromFundId: number | null;
  readonly toFundId: number | null;
  readonly fromTreasuryAccountId: number | null;
  readonly toTreasuryAccountId: number | null;
  readonly description: string;
}
