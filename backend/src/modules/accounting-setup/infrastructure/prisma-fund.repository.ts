import { Injectable } from '@nestjs/common';
import { decimalToNumber } from '../../../common/mappers/value-mappers.js';
import type { Transaction } from '../../../common/persistence/transaction.js';
import type { TenantScope } from '../../../common/tenancy/tenant-scope.js';
import { clientOf } from '../../../infrastructure/prisma/prisma-transaction.js';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service.js';
import type {
  FundFacts,
  FundRecord,
  FundRepository,
} from '../application/fund.repository.js';

const BASE_SELECT = {
  id: true,
  denominationId: true,
  congregationId: true,
  name: true,
  isActive: true,
} as const;

type FundSelectRow = {
  id: number;
  denominationId: number;
  congregationId: number | null;
  name: string;
  isActive: boolean;
  directives?: Array<{ id: number; name: string }>;
};

function toFundRecord(row: FundSelectRow): FundRecord {
  const directive = row.directives?.[0] ?? null;
  return {
    id: row.id,
    denominationId: row.denominationId,
    congregationId: row.congregationId,
    directiveId: directive?.id ?? null,
    directiveName: directive?.name ?? null,
    name: row.name,
    isActive: row.isActive,
  };
}

/**
 * Funds may belong to the denomination (shared) or to one congregation (local committees/directives).
 * Congregation scopes only see shared funds plus their own local funds.
 */
@Injectable()
export class PrismaFundRepository implements FundRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(scope: TenantScope): Promise<FundRecord[]> {
    const rows = await this.prisma.fund.findMany({
      where: this.visibleWhere(scope),
      select: this.selectFor(scope),
      orderBy: { id: 'asc' },
    });
    return rows.map(toFundRecord);
  }

  async find(
    scope: TenantScope,
    id: number,
    transaction?: Transaction,
  ): Promise<FundRecord | null> {
    const row = await clientOf(this.prisma, transaction).fund.findFirst({
      where: { id, ...this.visibleWhere(scope) },
      select: this.selectFor(scope),
    });
    return row ? toFundRecord(row) : null;
  }

  private visibleWhere(scope: TenantScope) {
    return scope.congregationId === null
      ? { denominationId: scope.denominationId }
      : {
          denominationId: scope.denominationId,
          OR: [{ congregationId: null }, { congregationId: scope.congregationId }],
        };
  }

  private selectFor(scope: TenantScope) {
    return scope.congregationId === null
      ? BASE_SELECT
      : {
          ...BASE_SELECT,
          directives: {
            where: { congregationId: scope.congregationId },
            select: { id: true, name: true },
            take: 1,
          },
        };
  }

  async facts(
    scope: TenantScope,
    year: number,
    fundIds?: readonly number[],
    transaction?: Transaction,
  ): Promise<ReadonlyMap<number, FundFacts>> {
    const client = clientOf(this.prisma, transaction);
    const { denominationId, congregationId } = scope;
    const fundFilter = fundIds ? { fundId: { in: [...fundIds] } } : {};
    const yearRange = {
      gte: new Date(Date.UTC(year, 0, 1)),
      lt: new Date(Date.UTC(year + 1, 0, 1)),
    };

    const [
      opening,
      inYear,
      anyMovement,
      budget,
      linkedDirectives,
      suggesting,
      nonZero,
      closedPeriodsInYear,
    ] = await Promise.all([
      client.fundOpeningBalance.groupBy({
        by: ['fundId'],
        where: {
          denominationId,
          year,
          ...(congregationId === null ? {} : { congregationId }),
          ...fundFilter,
        },
        _sum: { amount: true },
      }),
      congregationId === null
        ? Promise.resolve([])
        : client.cashTransaction.groupBy({
            by: ['fundId'],
            where: {
              denominationId,
              congregationId,
              postedOn: yearRange,
              ...fundFilter,
            },
            _count: { _all: true },
          }),
      client.cashTransaction.groupBy({
        by: ['fundId'],
        where: { denominationId, ...fundFilter },
        _count: { _all: true },
      }),
      client.budgetLine.groupBy({
        by: ['fundId'],
        where: { denominationId, ...fundFilter },
        _count: { _all: true },
      }),
      client.directive.groupBy({
        by: ['fundId'],
        where: {
          denominationId,
          fundId: fundIds ? { in: [...fundIds] } : { not: null },
        },
        _count: { _all: true },
      }),
      client.account.findMany({
        where: {
          denominationId,
          defaultFundId: fundIds ? { in: [...fundIds] } : { not: null },
        },
        select: { defaultFundId: true, isActive: true },
      }),
      client.fundOpeningBalance.groupBy({
        by: ['fundId'],
        where: { denominationId, amount: { not: 0 }, ...fundFilter },
        _count: { _all: true },
      }),
      congregationId === null
        ? Promise.resolve(0)
        : client.accountingPeriod.count({
            where: { denominationId, congregationId, year, status: 'CLOSED' },
          }),
    ]);

    const hasClosedPeriodsInYear = closedPeriodsInYear > 0;
    const facts = new Map<number, FundFacts>();
    const of = (fundId: number): FundFacts =>
      facts.get(fundId) ?? {
        openingBalance: 0,
        hasMovementsInYear: false,
        hasClosedPeriodsInYear,
        hasMovements: false,
        hasBudgetLines: false,
        hasDirectives: false,
        suggestingAccounts: 0,
        suggestingActiveAccounts: 0,
        hasOpeningBalances: false,
      };
    const patch = (fundId: number, change: Partial<FundFacts>): void => {
      facts.set(fundId, { ...of(fundId), ...change });
    };

    if (hasClosedPeriodsInYear) {
      const targetIds =
        fundIds ??
        (
          await client.fund.findMany({
            where: this.visibleWhere(scope),
            select: { id: true },
          })
        ).map((fund) => fund.id);
      for (const fundId of targetIds) {
        patch(fundId, { hasClosedPeriodsInYear: true });
      }
    }

    for (const row of opening) {
      patch(row.fundId, {
        openingBalance: row._sum.amount ? decimalToNumber(row._sum.amount) : 0,
      });
    }
    for (const row of inYear) {
      patch(row.fundId, { hasMovementsInYear: true });
    }
    for (const row of anyMovement) {
      patch(row.fundId, { hasMovements: true });
    }
    for (const row of budget) {
      patch(row.fundId, { hasBudgetLines: true });
    }
    for (const row of linkedDirectives) {
      if (row.fundId !== null) {
        patch(row.fundId, { hasDirectives: true });
      }
    }
    for (const row of nonZero) {
      patch(row.fundId, { hasOpeningBalances: true });
    }
    for (const account of suggesting) {
      if (account.defaultFundId === null) {
        continue;
      }
      const current = of(account.defaultFundId);
      patch(account.defaultFundId, {
        suggestingAccounts: current.suggestingAccounts + 1,
        suggestingActiveAccounts:
          current.suggestingActiveAccounts + (account.isActive ? 1 : 0),
      });
    }
    return facts;
  }

  async create(
    scope: TenantScope,
    data: { name: string; isActive: boolean },
    transaction: Transaction,
  ): Promise<FundRecord> {
    const congregationId = scope.congregationId;
    const scopeKey = congregationId === null ? 'D' : `C:${congregationId}`;
    const row = await clientOf(this.prisma, transaction).fund.create({
      data: {
        denominationId: scope.denominationId,
        congregationId,
        scopeKey,
        ...data,
      },
      select: BASE_SELECT,
    });
    return toFundRecord(row);
  }

  async update(
    scope: TenantScope,
    id: number,
    data: { name: string; isActive: boolean },
    transaction: Transaction,
  ): Promise<FundRecord> {
    const row = await clientOf(this.prisma, transaction).fund.update({
      where: {
        denominationId_id: { denominationId: scope.denominationId, id },
      },
      data,
      select: this.selectFor(scope),
    });
    return toFundRecord(row);
  }

  async delete(
    scope: TenantScope,
    id: number,
    transaction: Transaction,
  ): Promise<void> {
    await clientOf(this.prisma, transaction).fund.delete({
      where: {
        denominationId_id: { denominationId: scope.denominationId, id },
      },
    });
  }

  async getOpeningBalance(
    scope: TenantScope,
    fundId: number,
    year: number,
    transaction: Transaction,
  ): Promise<number> {
    const row = await clientOf(
      this.prisma,
      transaction,
    ).fundOpeningBalance.findUnique({
      where: {
        congregationId_fundId_year: {
          congregationId: scope.requireCongregationId(),
          fundId,
          year,
        },
      },
    });
    return row ? decimalToNumber(row.amount) : 0;
  }

  async setOpeningBalance(
    scope: TenantScope,
    fundId: number,
    year: number,
    amount: number,
    transaction: Transaction,
  ): Promise<void> {
    const congregationId = scope.requireCongregationId();
    await clientOf(this.prisma, transaction).fundOpeningBalance.upsert({
      where: {
        congregationId_fundId_year: { congregationId, fundId, year },
      },
      create: {
        denominationId: scope.denominationId,
        congregationId,
        fundId,
        year,
        amount,
      },
      update: { amount },
    });
  }

  async deleteOpeningBalances(
    scope: TenantScope,
    fundId: number,
    transaction: Transaction,
  ): Promise<void> {
    await clientOf(this.prisma, transaction).fundOpeningBalance.deleteMany({
      where: { denominationId: scope.denominationId, fundId },
    });
  }
}
