import { Injectable } from '@nestjs/common';
import {
  VoucherTypes,
  fromCents,
  toCents,
} from '../../../common/accounting/accounting-rules.js';
import { isOpeningBalanceLocked } from '../../../common/accounting/opening-balance.policy.js';
import { reconcileOpeningBalances } from '../../../common/accounting/opening-balance-reconciliation.js';
import type { PeriodRecord } from '../../../common/accounting/period-view.js';
import {
  decimalToNumber,
  parseIsoDate,
  toIsoDate,
  toIsoDateOrNull,
  toIsoDateTimeOrNull,
} from '../../../common/mappers/value-mappers.js';
import { formatVoucherCode } from '../../../common/numbering/document-numbering.service.js';
import type { Transaction } from '../../../common/persistence/transaction.js';
import type { TenantScope } from '../../../common/tenancy/tenant-scope.js';
import { comparableText } from '../../../common/text/comparable-text.js';
import { clientOf } from '../../../infrastructure/prisma/prisma-transaction.js';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service.js';
import type {
  CreateTreasuryHandoverInput,
  InternalTransferView,
  OpeningBalanceAccountItemView,
  OpeningBalanceFundItemView,
  OpeningBalanceSourceValue,
  OpeningBalancesMatrixView,
  SaveTreasuryAccountInput,
  TreasuryAccountKindValue,
  TreasuryAccountRowView,
  TreasuryHandoverView,
} from '../application/treasury.models.js';
import type {
  OpeningFundLockSnapshot,
  TreasuryRepository,
} from '../application/treasury.repository.js';

@Injectable()
export class PrismaTreasuryRepository implements TreasuryRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listAccounts(
    scope: TenantScope,
    year: number,
  ): Promise<TreasuryAccountRowView[]> {
    if (scope.congregationId === null) {
      return [];
    }
    const rows = await this.prisma.treasuryAccount.findMany({
      where: {
        denominationId: scope.denominationId,
        congregationId: scope.congregationId,
      },
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }, { id: 'asc' }],
      include: {
        directive: { select: { name: true } },
        openingBalances: {
          where: { year },
          select: { amount: true },
          take: 1,
        },
        _count: {
          select: {
            outgoingTransfers: true,
            incomingTransfers: true,
            openingBalances: true,
          },
        },
      },
    });
    return rows.map((row) => ({
      id: row.id,
      denominationId: row.denominationId,
      congregationId: row.congregationId,
      kind: row.kind as TreasuryAccountKindValue,
      name: row.name,
      institutionName: row.institutionName,
      accountMask: row.accountMask,
      currencyCode: row.currencyCode,
      responsibleName: row.responsibleName,
      directiveId: row.directiveId,
      directiveName: row.directive?.name ?? null,
      isActive: row.isActive,
      openingBalance: row.openingBalances[0]
        ? decimalToNumber(row.openingBalances[0].amount)
        : 0,
      inUse:
        row._count.outgoingTransfers > 0 ||
        row._count.incomingTransfers > 0 ||
        (row.openingBalances[0]
          ? decimalToNumber(row.openingBalances[0].amount) !== 0
          : row._count.openingBalances > 0),
    }));
  }

  async findAccount(
    scope: TenantScope,
    id: number,
    year: number,
    transaction?: Transaction,
  ): Promise<TreasuryAccountRowView | null> {
    const row = await clientOf(
      this.prisma,
      transaction,
    ).treasuryAccount.findFirst({
      where: {
        id,
        denominationId: scope.denominationId,
        congregationId: scope.requireCongregationId(),
      },
      include: {
        directive: { select: { name: true } },
        openingBalances: {
          where: { year },
          select: { amount: true },
          take: 1,
        },
        _count: {
          select: {
            outgoingTransfers: true,
            incomingTransfers: true,
            openingBalances: true,
          },
        },
      },
    });
    if (!row) {
      return null;
    }
    return {
      id: row.id,
      denominationId: row.denominationId,
      congregationId: row.congregationId,
      kind: row.kind as TreasuryAccountKindValue,
      name: row.name,
      institutionName: row.institutionName,
      accountMask: row.accountMask,
      currencyCode: row.currencyCode,
      responsibleName: row.responsibleName,
      directiveId: row.directiveId,
      directiveName: row.directive?.name ?? null,
      isActive: row.isActive,
      openingBalance: row.openingBalances[0]
        ? decimalToNumber(row.openingBalances[0].amount)
        : 0,
      inUse:
        row._count.outgoingTransfers > 0 ||
        row._count.incomingTransfers > 0 ||
        (row.openingBalances[0]
          ? decimalToNumber(row.openingBalances[0].amount) !== 0
          : row._count.openingBalances > 0),
    };
  }

  async hasAccountName(
    scope: TenantScope,
    name: string,
    excludeId: number | null,
    transaction: Transaction,
  ): Promise<boolean> {
    const rows = await clientOf(
      this.prisma,
      transaction,
    ).treasuryAccount.findMany({
      where: {
        denominationId: scope.denominationId,
        congregationId: scope.requireCongregationId(),
        ...(excludeId === null ? {} : { id: { not: excludeId } }),
      },
      select: { name: true },
    });
    const target = comparableText(name);
    return rows.some((row) => comparableText(row.name) === target);
  }

  async directiveExists(
    scope: TenantScope,
    directiveId: number,
    transaction: Transaction,
  ): Promise<boolean> {
    const found = await clientOf(this.prisma, transaction).directive.findFirst({
      where: {
        id: directiveId,
        denominationId: scope.denominationId,
        congregationId: scope.requireCongregationId(),
      },
      select: { id: true },
    });
    return found !== null;
  }

  async createAccount(
    scope: TenantScope,
    data: SaveTreasuryAccountInput,
    transaction: Transaction,
  ): Promise<number> {
    const created = await clientOf(
      this.prisma,
      transaction,
    ).treasuryAccount.create({
      data: {
        denominationId: scope.denominationId,
        congregationId: scope.requireCongregationId(),
        ...data,
      },
      select: { id: true },
    });
    return created.id;
  }

  async updateAccount(
    scope: TenantScope,
    id: number,
    data: SaveTreasuryAccountInput,
    transaction: Transaction,
  ): Promise<void> {
    await clientOf(this.prisma, transaction).treasuryAccount.updateMany({
      where: {
        id,
        denominationId: scope.denominationId,
        congregationId: scope.requireCongregationId(),
      },
      data,
    });
  }

  async deleteAccount(
    scope: TenantScope,
    id: number,
    transaction: Transaction,
  ): Promise<void> {
    const client = clientOf(this.prisma, transaction);
    const congregationId = scope.requireCongregationId();
    await client.treasuryAccountOpeningBalance.deleteMany({
      where: {
        denominationId: scope.denominationId,
        congregationId,
        treasuryAccountId: id,
      },
    });
    await client.treasuryAccount.deleteMany({
      where: {
        id,
        denominationId: scope.denominationId,
        congregationId,
      },
    });
  }

  async getOpeningMatrix(
    scope: TenantScope,
    year: number,
    transaction?: Transaction,
  ): Promise<OpeningBalancesMatrixView> {
    const client = clientOf(this.prisma, transaction);
    const congregationId = scope.congregationId;
    const yearRange = {
      gte: parseIsoDate(`${year}-01-01`),
      lt: parseIsoDate(`${year + 1}-01-01`),
    };

    const funds = await client.fund.findMany({
      where:
        congregationId === null
          ? { denominationId: scope.denominationId }
          : {
              denominationId: scope.denominationId,
              OR: [{ congregationId: null }, { congregationId }],
            },
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        name: true,
        congregationId: true,
        isActive: true,
        directives:
          congregationId === null
            ? false
            : {
                where: { congregationId },
                select: { name: true },
                take: 1,
              },
        fundOpeningBalances: {
          where: {
            denominationId: scope.denominationId,
            year,
            ...(congregationId === null ? {} : { congregationId }),
          },
          select: {
            amount: true,
            effectiveOn: true,
            source: true,
            actaReference: true,
            notes: true,
          },
        },
      },
    });

    if (congregationId === null) {
      const fundItems: OpeningBalanceFundItemView[] = funds.map((fund) => {
        const totalCents = fund.fundOpeningBalances.reduce(
          (sum, row) => sum + toCents(decimalToNumber(row.amount)),
          0,
        );
        return {
          fundId: fund.id,
          fundName: fund.name,
          congregationId: fund.congregationId,
          directiveName: null,
          isActive: fund.isActive,
          amount: fromCents(totalCents),
          openingLocked: true,
          effectiveOn: null,
          source: 'INITIAL_ONBOARDING',
          actaReference: null,
          notes: null,
        };
      });
      return {
        year,
        congregationScoped: false,
        hasClosedPeriodsInYear: false,
        effectiveOn: null,
        actaReference: null,
        funds: fundItems,
        treasuryAccounts: [],
        reconciliation: reconcileOpeningBalances(
          fundItems.map((item) => item.amount),
          [],
        ),
        latestHandover: null,
      };
    }

    const [movedFunds, closedPeriods, accounts, latestHandoverRow] =
      await Promise.all([
        client.cashTransaction.groupBy({
          by: ['fundId'],
          where: {
            denominationId: scope.denominationId,
            congregationId,
            postedOn: yearRange,
          },
          _count: { _all: true },
        }),
        client.accountingPeriod.count({
          where: {
            denominationId: scope.denominationId,
            congregationId,
            year,
            status: 'CLOSED',
          },
        }),
        client.treasuryAccount.findMany({
          where: {
            denominationId: scope.denominationId,
            congregationId,
          },
          orderBy: [{ isActive: 'desc' }, { name: 'asc' }, { id: 'asc' }],
          select: {
            id: true,
            name: true,
            kind: true,
            currencyCode: true,
            isActive: true,
            directive: { select: { name: true } },
            openingBalances: {
              where: { year },
              select: {
                amount: true,
                effectiveOn: true,
                actaReference: true,
                notes: true,
              },
              take: 1,
            },
          },
        }),
        client.treasuryHandover.findFirst({
          where: {
            denominationId: scope.denominationId,
            congregationId,
            year,
          },
          orderBy: [{ effectiveOn: 'desc' }, { id: 'desc' }],
        }),
      ]);

    const movedFundIds = new Set(movedFunds.map((row) => row.fundId));
    const hasClosedPeriodsInYear = closedPeriods > 0;

    const fundItems: OpeningBalanceFundItemView[] = funds.map((fund) => {
      const opening = fund.fundOpeningBalances[0];
      return {
        fundId: fund.id,
        fundName: fund.name,
        congregationId: fund.congregationId,
        directiveName: fund.directives?.[0]?.name ?? null,
        isActive: fund.isActive,
        amount: opening ? decimalToNumber(opening.amount) : 0,
        openingLocked: isOpeningBalanceLocked({
          congregationScoped: true,
          hasMovementsInYear: movedFundIds.has(fund.id),
          hasClosedPeriodsInYear,
        }),
        effectiveOn: toIsoDateOrNull(opening?.effectiveOn),
        source:
          (opening?.source as OpeningBalanceSourceValue) ??
          'INITIAL_ONBOARDING',
        actaReference: opening?.actaReference ?? null,
        notes: opening?.notes ?? null,
      };
    });

    const accountItems: OpeningBalanceAccountItemView[] = accounts.map(
      (account) => {
        const opening = account.openingBalances[0];
        return {
          treasuryAccountId: account.id,
          name: account.name,
          kind: account.kind as TreasuryAccountKindValue,
          currencyCode: account.currencyCode,
          directiveName: account.directive?.name ?? null,
          isActive: account.isActive,
          amount: opening ? decimalToNumber(opening.amount) : 0,
          effectiveOn: toIsoDateOrNull(opening?.effectiveOn),
          actaReference: opening?.actaReference ?? null,
          notes: opening?.notes ?? null,
        };
      },
    );

    const firstMeta =
      fundItems.find((f) => f.effectiveOn !== null || f.actaReference !== null) ??
      accountItems.find(
        (a) => a.effectiveOn !== null || a.actaReference !== null,
      );

    return {
      year,
      congregationScoped: true,
      hasClosedPeriodsInYear,
      effectiveOn: firstMeta?.effectiveOn ?? null,
      actaReference: firstMeta?.actaReference ?? null,
      funds: fundItems,
      treasuryAccounts: accountItems,
      reconciliation: reconcileOpeningBalances(
        fundItems.map((item) => item.amount),
        accountItems.map((item) => item.amount),
      ),
      latestHandover: latestHandoverRow
        ? toHandoverView(latestHandoverRow)
        : null,
    };
  }

  async listFundOpeningSnapshots(
    scope: TenantScope,
    year: number,
    fundIds: readonly number[],
    transaction: Transaction,
  ): Promise<ReadonlyMap<number, OpeningFundLockSnapshot>> {
    const client = clientOf(this.prisma, transaction);
    const congregationId = scope.requireCongregationId();
    const yearRange = {
      gte: parseIsoDate(`${year}-01-01`),
      lt: parseIsoDate(`${year + 1}-01-01`),
    };
    const [openings, moved, closedPeriods] = await Promise.all([
      client.fundOpeningBalance.findMany({
        where: {
          denominationId: scope.denominationId,
          congregationId,
          year,
          fundId: { in: [...fundIds] },
        },
        select: { fundId: true, amount: true },
      }),
      client.cashTransaction.groupBy({
        by: ['fundId'],
        where: {
          denominationId: scope.denominationId,
          congregationId,
          postedOn: yearRange,
          fundId: { in: [...fundIds] },
        },
        _count: { _all: true },
      }),
      client.accountingPeriod.count({
        where: {
          denominationId: scope.denominationId,
          congregationId,
          year,
          status: 'CLOSED',
        },
      }),
    ]);

    const amountByFund = new Map(
      openings.map((row) => [row.fundId, decimalToNumber(row.amount)]),
    );
    const movedSet = new Set(moved.map((row) => row.fundId));
    const hasClosedPeriodsInYear = closedPeriods > 0;

    return new Map(
      fundIds.map((fundId) => [
        fundId,
        {
          fundId,
          currentAmount: amountByFund.get(fundId) ?? 0,
          hasMovementsInYear: movedSet.has(fundId),
          hasClosedPeriodsInYear,
        },
      ]),
    );
  }

  async saveFundOpeningBalances(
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
  ): Promise<void> {
    const client = clientOf(this.prisma, transaction);
    const congregationId = scope.requireCongregationId();
    const effectiveOn = meta.effectiveOn ? parseIsoDate(meta.effectiveOn) : null;

    for (const entry of entries) {
      await client.fundOpeningBalance.upsert({
        where: {
          congregationId_fundId_year: {
            congregationId,
            fundId: entry.fundId,
            year,
          },
        },
        create: {
          denominationId: scope.denominationId,
          congregationId,
          fundId: entry.fundId,
          year,
          amount: entry.amount,
          effectiveOn,
          source: meta.source,
          actaReference: meta.actaReference,
          notes: meta.notes,
          createdById: meta.createdById,
        },
        update: {
          amount: entry.amount,
          effectiveOn,
          source: meta.source,
          actaReference: meta.actaReference,
          notes: meta.notes,
          createdById: meta.createdById,
        },
      });
    }
  }

  async saveAccountOpeningBalances(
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
  ): Promise<void> {
    const client = clientOf(this.prisma, transaction);
    const congregationId = scope.requireCongregationId();
    const effectiveOn = meta.effectiveOn ? parseIsoDate(meta.effectiveOn) : null;

    for (const entry of entries) {
      await client.treasuryAccountOpeningBalance.upsert({
        where: {
          congregationId_treasuryAccountId_year: {
            congregationId,
            treasuryAccountId: entry.treasuryAccountId,
            year,
          },
        },
        create: {
          denominationId: scope.denominationId,
          congregationId,
          treasuryAccountId: entry.treasuryAccountId,
          year,
          amount: entry.amount,
          effectiveOn,
          actaReference: meta.actaReference,
          notes: meta.notes,
          createdById: meta.createdById,
        },
        update: {
          amount: entry.amount,
          effectiveOn,
          actaReference: meta.actaReference,
          notes: meta.notes,
          createdById: meta.createdById,
        },
      });
    }
  }

  countVisibleFunds(
    scope: TenantScope,
    fundIds: readonly number[],
    transaction: Transaction,
  ): Promise<number> {
    if (fundIds.length === 0) {
      return Promise.resolve(0);
    }
    const congregationId = scope.requireCongregationId();
    return clientOf(this.prisma, transaction).fund.count({
      where: {
        denominationId: scope.denominationId,
        id: { in: [...fundIds] },
        OR: [{ congregationId: null }, { congregationId }],
      },
    });
  }

  countSedeAccounts(
    scope: TenantScope,
    accountIds: readonly number[],
    transaction: Transaction,
  ): Promise<number> {
    if (accountIds.length === 0) {
      return Promise.resolve(0);
    }
    return clientOf(this.prisma, transaction).treasuryAccount.count({
      where: {
        denominationId: scope.denominationId,
        congregationId: scope.requireCongregationId(),
        id: { in: [...accountIds] },
      },
    });
  }

  async listHandovers(
    scope: TenantScope,
    year: number | null,
  ): Promise<TreasuryHandoverView[]> {
    if (scope.congregationId === null) {
      return [];
    }
    const rows = await this.prisma.treasuryHandover.findMany({
      where: {
        denominationId: scope.denominationId,
        congregationId: scope.congregationId,
        ...(year === null ? {} : { year }),
      },
      orderBy: [{ effectiveOn: 'desc' }, { id: 'desc' }],
    });
    return rows.map(toHandoverView);
  }

  async findHandover(
    scope: TenantScope,
    id: number,
    transaction: Transaction,
  ): Promise<TreasuryHandoverView | null> {
    const row = await clientOf(
      this.prisma,
      transaction,
    ).treasuryHandover.findFirst({
      where: {
        id,
        denominationId: scope.denominationId,
        congregationId: scope.requireCongregationId(),
      },
    });
    return row ? toHandoverView(row) : null;
  }

  async createHandover(
    scope: TenantScope,
    data: CreateTreasuryHandoverInput & {
      readonly totalFundsOpening: number;
      readonly totalAccountsOpening: number;
      readonly createdById: number;
    },
    transaction: Transaction,
  ): Promise<TreasuryHandoverView> {
    const row = await clientOf(this.prisma, transaction).treasuryHandover.create(
      {
        data: {
          denominationId: scope.denominationId,
          congregationId: scope.requireCongregationId(),
          year: data.year,
          effectiveOn: parseIsoDate(data.effectiveOn),
          actaReference: data.actaReference,
          outgoingTreasurerName: data.outgoingTreasurerName,
          incomingTreasurerName: data.incomingTreasurerName,
          pastorName: data.pastorName,
          fiscalName: data.fiscalName,
          totalFundsOpening: data.totalFundsOpening,
          totalAccountsOpening: data.totalAccountsOpening,
          notes: data.notes,
          status: 'DRAFT',
          createdById: data.createdById,
        },
      },
    );
    return toHandoverView(row);
  }

  async signHandover(
    scope: TenantScope,
    id: number,
    signedAt: Date,
    transaction: Transaction,
  ): Promise<TreasuryHandoverView> {
    const client = clientOf(this.prisma, transaction);
    const congregationId = scope.requireCongregationId();
    await client.treasuryHandover.updateMany({
      where: {
        id,
        denominationId: scope.denominationId,
        congregationId,
      },
      data: { status: 'SIGNED', signedAt },
    });
    const row = await client.treasuryHandover.findFirstOrThrow({
      where: {
        id,
        denominationId: scope.denominationId,
        congregationId,
      },
    });
    return toHandoverView(row);
  }

  async listTransfers(
    scope: TenantScope,
    year: number | null,
  ): Promise<InternalTransferView[]> {
    if (scope.congregationId === null) {
      return [];
    }
    const rows = await this.prisma.internalTransfer.findMany({
      where: {
        denominationId: scope.denominationId,
        congregationId: scope.congregationId,
        ...(year === null
          ? {}
          : {
              postedOn: {
                gte: parseIsoDate(`${year}-01-01`),
                lt: parseIsoDate(`${year + 1}-01-01`),
              },
            }),
      },
      orderBy: [{ postedOn: 'desc' }, { id: 'desc' }],
      include: {
        voucher: { select: { type: true, number: true, issuedOn: true } },
        fromFund: { select: { name: true } },
        toFund: { select: { name: true } },
        fromTreasuryAccount: { select: { name: true } },
        toTreasuryAccount: { select: { name: true } },
      },
    });
    return rows.map(toTransferView);
  }

  async findTransferPeriod(
    scope: TenantScope,
    year: number,
    month: number,
    transaction: Transaction,
  ): Promise<PeriodRecord | null> {
    const row = await clientOf(
      this.prisma,
      transaction,
    ).accountingPeriod.findFirst({
      where: {
        denominationId: scope.denominationId,
        congregationId: scope.requireCongregationId(),
        year,
        month,
      },
    });
    if (!row) {
      return null;
    }
    return {
      id: row.id,
      year: row.year,
      month: row.month,
      status: row.status,
      closedAt: row.closedAt,
    };
  }

  async createTransfer(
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
  ): Promise<InternalTransferView> {
    const client = clientOf(this.prisma, transaction);
    const congregationId = scope.requireCongregationId();
    const postedDate = parseIsoDate(data.postedOn);
    const voucher = await client.voucher.create({
      data: {
        denominationId: scope.denominationId,
        congregationId,
        type: VoucherTypes.transfer,
        number: data.voucherNumber,
        issuedOn: postedDate,
      },
      select: { id: true },
    });
    const row = await client.internalTransfer.create({
      data: {
        denominationId: scope.denominationId,
        congregationId,
        periodId: data.periodId,
        voucherId: voucher.id,
        postedOn: postedDate,
        amount: data.amount,
        fromFundId: data.fromFundId,
        toFundId: data.toFundId,
        fromTreasuryAccountId: data.fromTreasuryAccountId,
        toTreasuryAccountId: data.toTreasuryAccountId,
        description: data.description,
        createdById: data.createdById,
      },
      include: {
        voucher: { select: { type: true, number: true, issuedOn: true } },
        fromFund: { select: { name: true } },
        toFund: { select: { name: true } },
        fromTreasuryAccount: { select: { name: true } },
        toTreasuryAccount: { select: { name: true } },
      },
    });
    return toTransferView(row);
  }

  async findTransfer(
    scope: TenantScope,
    id: number,
    transaction: Transaction,
  ): Promise<
    (InternalTransferView & { periodId: number; voucherId: number | null }) | null
  > {
    const row = await clientOf(
      this.prisma,
      transaction,
    ).internalTransfer.findFirst({
      where: {
        id,
        denominationId: scope.denominationId,
        congregationId: scope.requireCongregationId(),
      },
      include: {
        voucher: { select: { type: true, number: true, issuedOn: true } },
        fromFund: { select: { name: true } },
        toFund: { select: { name: true } },
        fromTreasuryAccount: { select: { name: true } },
        toTreasuryAccount: { select: { name: true } },
      },
    });
    if (!row) {
      return null;
    }
    return {
      ...toTransferView(row),
      periodId: row.periodId,
      voucherId: row.voucherId,
    };
  }

  async voidTransfer(
    scope: TenantScope,
    id: number,
    voucherId: number | null,
    voidedAt: Date,
    voidReason: string,
    transaction: Transaction,
  ): Promise<InternalTransferView> {
    const client = clientOf(this.prisma, transaction);
    const congregationId = scope.requireCongregationId();
    await client.internalTransfer.updateMany({
      where: {
        id,
        denominationId: scope.denominationId,
        congregationId,
      },
      data: { voidedAt, voidReason },
    });
    if (voucherId !== null) {
      await client.voucher.updateMany({
        where: {
          id: voucherId,
          denominationId: scope.denominationId,
          congregationId,
        },
        data: { voidedAt, voidReason },
      });
    }
    const row = await client.internalTransfer.findFirstOrThrow({
      where: {
        id,
        denominationId: scope.denominationId,
        congregationId,
      },
      include: {
        voucher: { select: { type: true, number: true, issuedOn: true } },
        fromFund: { select: { name: true } },
        toFund: { select: { name: true } },
        fromTreasuryAccount: { select: { name: true } },
        toTreasuryAccount: { select: { name: true } },
      },
    });
    return toTransferView(row);
  }
}

function toHandoverView(row: {
  id: number;
  congregationId: number;
  year: number;
  effectiveOn: Date;
  actaReference: string | null;
  outgoingTreasurerName: string;
  incomingTreasurerName: string;
  pastorName: string | null;
  fiscalName: string | null;
  totalFundsOpening: { toNumber(): number };
  totalAccountsOpening: { toNumber(): number };
  notes: string | null;
  status: 'DRAFT' | 'SIGNED';
  signedAt: Date | null;
}): TreasuryHandoverView {
  return {
    id: row.id,
    congregationId: row.congregationId,
    year: row.year,
    effectiveOn: toIsoDate(row.effectiveOn),
    actaReference: row.actaReference,
    outgoingTreasurerName: row.outgoingTreasurerName,
    incomingTreasurerName: row.incomingTreasurerName,
    pastorName: row.pastorName,
    fiscalName: row.fiscalName,
    totalFundsOpening: decimalToNumber(row.totalFundsOpening),
    totalAccountsOpening: decimalToNumber(row.totalAccountsOpening),
    notes: row.notes,
    status: row.status,
    signedAt: toIsoDateTimeOrNull(row.signedAt),
  };
}

function toTransferView(row: {
  id: number;
  postedOn: Date;
  amount: { toNumber(): number };
  fromFundId: number | null;
  toFundId: number | null;
  fromTreasuryAccountId: number | null;
  toTreasuryAccountId: number | null;
  description: string;
  voidedAt: Date | null;
  voidReason: string | null;
  voucher: { type: string; number: number; issuedOn: Date } | null;
  fromFund: { name: string } | null;
  toFund: { name: string } | null;
  fromTreasuryAccount: { name: string } | null;
  toTreasuryAccount: { name: string } | null;
}): InternalTransferView {
  const postedOn = toIsoDate(row.postedOn);
  return {
    id: row.id,
    voucherCode: row.voucher
      ? formatVoucherCode(row.voucher.type, row.voucher.issuedOn, row.voucher.number)
      : `TR-${postedOn.slice(0, 4)}-${String(row.id).padStart(5, '0')}`,
    postedOn,
    amount: decimalToNumber(row.amount),
    fromFundId: row.fromFundId,
    fromFundName: row.fromFund?.name ?? null,
    toFundId: row.toFundId,
    toFundName: row.toFund?.name ?? null,
    fromTreasuryAccountId: row.fromTreasuryAccountId,
    fromTreasuryAccountName: row.fromTreasuryAccount?.name ?? null,
    toTreasuryAccountId: row.toTreasuryAccountId,
    toTreasuryAccountName: row.toTreasuryAccount?.name ?? null,
    description: row.description,
    voidedAt: toIsoDateTimeOrNull(row.voidedAt),
    voidReason: row.voidReason,
  };
}
