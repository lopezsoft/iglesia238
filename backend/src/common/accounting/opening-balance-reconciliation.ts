import { fromCents, toCents } from './accounting-rules.js';

export interface OpeningReconciliationResult {
  readonly totalFunds: number;
  readonly totalTreasuryAccounts: number;
  readonly difference: number;
  readonly isBalanced: boolean;
}

/**
 * Reconciles total opening balances by purpose (funds/directives) against total opening balances
 * by custody (cash boxes/banks/wallets) using integer cents to avoid float drift.
 */
export function reconcileOpeningBalances(
  fundAmounts: readonly number[],
  accountAmounts: readonly number[],
): OpeningReconciliationResult {
  const fundsCents = fundAmounts.reduce((sum, value) => sum + toCents(value), 0);
  const accountsCents = accountAmounts.reduce(
    (sum, value) => sum + toCents(value),
    0,
  );
  const diffCents = fundsCents - accountsCents;
  return {
    totalFunds: fromCents(fundsCents),
    totalTreasuryAccounts: fromCents(accountsCents),
    difference: fromCents(diffCents),
    isBalanced: diffCents === 0,
  };
}
