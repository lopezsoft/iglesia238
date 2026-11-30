import { reconcileOpeningBalances } from './opening-balance-reconciliation.js';

describe('reconcileOpeningBalances', () => {
  it('detects balanced sums in integer cents without float drift', () => {
    const result = reconcileOpeningBalances(
      [100.1, 200.2, 50.3],
      [150.25, 200.35],
    );
    expect(result).toEqual({
      totalFunds: 350.6,
      totalTreasuryAccounts: 350.6,
      difference: 0,
      isBalanced: true,
    });
  });

  it('reports signed difference when funds and treasury accounts do not match', () => {
    const result = reconcileOpeningBalances([1_000_000, 250_000], [900_000]);
    expect(result).toEqual({
      totalFunds: 1_250_000,
      totalTreasuryAccounts: 900_000,
      difference: 350_000,
      isBalanced: false,
    });
  });
});
