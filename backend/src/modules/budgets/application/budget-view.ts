import { roundMoney } from '../../../common/accounting/accounting-rules.js';
import type {
  BudgetBalanceView,
  BudgetCommitteeBalanceRow,
  BudgetData,
  BudgetTypeValue,
  BudgetView,
  ExecutionRow,
} from './budget.models.js';
import {
  budgetTotals,
  executedAmount,
  executionPct,
  groupByCommittee,
  toLineRow,
} from './budget-execution.js';

export function emptyView(type: BudgetTypeValue): BudgetView {
  const none = budgetTotals([]);
  return {
    type,
    budgetId: null,
    status: null,
    incomeIncreaseRate: null,
    lines: [],
    totals: none,
    incomeTotals: none,
    expenseTotals: none,
    groups: [],
  };
}

/** The view of one budget with the execution of each line; `null` budget is the empty view. */
export function buildView(
  type: BudgetTypeValue,
  budget: BudgetData | null,
  execution: readonly ExecutionRow[],
): BudgetView {
  if (!budget) {
    return emptyView(type);
  }
  const rows = budget.lines
    .map((line) =>
      toLineRow(
        line,
        executedAmount(execution, line.accountId, line.fundId, line.nature),
        type === 'COMMITTEE'
          ? budget.lines
              .filter(
                (other) =>
                  other.accountId === line.accountId &&
                  other.fundId !== line.fundId,
              )
              .map((other) => other.fundName)
          : [],
      ),
    )
    .sort(
      (a, b) =>
        a.fundName.localeCompare(b.fundName, 'es') ||
        a.accountCode.localeCompare(b.accountCode),
    );
  return {
    type,
    budgetId: budget.id,
    status: budget.status,
    incomeIncreaseRate: budget.incomeIncreaseRate,
    lines: rows,
    totals: budgetTotals(rows),
    incomeTotals: budgetTotals(rows.filter((row) => row.nature === 'INCOME')),
    expenseTotals: budgetTotals(rows.filter((row) => row.nature === 'EXPENSE')),
    groups: type === 'COMMITTEE' ? groupByCommittee(rows) : [],
  };
}

/** Balance consolidado de presupuesto fijo + comités (proyectado vs ejecutado real). */
export function buildBalanceView(
  fixed: BudgetView,
  committee: BudgetView,
): BudgetBalanceView {
  const incomeBudgeted = roundMoney(
    fixed.incomeTotals.annual + committee.incomeTotals.annual,
  );
  const incomeExecuted = roundMoney(
    fixed.incomeTotals.executed + committee.incomeTotals.executed,
  );
  const fixedExpenseBudgeted = fixed.expenseTotals.annual;
  const fixedExpenseExecuted = fixed.expenseTotals.executed;
  const committeeExpenseBudgeted = committee.expenseTotals.annual;
  const committeeExpenseExecuted = committee.expenseTotals.executed;
  const totalExpenseBudgeted = roundMoney(
    fixedExpenseBudgeted + committeeExpenseBudgeted,
  );
  const totalExpenseExecuted = roundMoney(
    fixedExpenseExecuted + committeeExpenseExecuted,
  );

  const committees: BudgetCommitteeBalanceRow[] = committee.groups.map((g) => ({
    fundId: g.fundId,
    fundName: g.fundName,
    lineCount: g.lines.length,
    budgeted: g.totals.annual,
    executed: g.totals.executed,
    executionPct: executionPct(g.totals.executed, g.totals.annual),
    difference: g.totals.difference,
  }));

  return {
    incomeBudgeted,
    incomeExecuted,
    fixedExpenseBudgeted,
    fixedExpenseExecuted,
    committeeExpenseBudgeted,
    committeeExpenseExecuted,
    totalExpenseBudgeted,
    totalExpenseExecuted,
    projectedBalance: roundMoney(incomeBudgeted - totalExpenseBudgeted),
    realBalance: roundMoney(incomeExecuted - totalExpenseExecuted),
    committees,
  };
}
