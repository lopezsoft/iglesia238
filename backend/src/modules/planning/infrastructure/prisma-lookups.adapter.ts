import { Injectable } from '@nestjs/common';
import { decimalToNumber } from '../../../common/mappers/value-mappers.js';
import { composeFullName } from '../../../common/people/full-name.js';
import { TenantScope } from '../../../common/tenancy/tenant-scope.js';
import { TenantScopedRepository } from '../../../common/tenancy/tenant-scoped.repository.js';
import { compareSpanish } from '../../../common/text/comparable-text.js';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service.js';
import type {
  BudgetLookupPort,
  GovernanceLookupPort,
} from '../application/ports/lookups.port.js';
import type {
  BudgetLineRef,
  DirectiveRef,
  MemberRef,
} from '../domain/planning.models.js';

@Injectable()
export class PrismaGovernanceLookupAdapter
  extends TenantScopedRepository
  implements GovernanceLookupPort
{
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async listDirectives(scope: TenantScope): Promise<DirectiveRef[]> {
    const rows = await this.prisma.directive.findMany({
      where: this.scoped(scope, {}),
      select: {
        id: true,
        name: true,
        kind: true,
        fundId: true,
        isActive: true,
        terms: {
          where: { status: 'ACTIVE' },
          select: { id: true, label: true },
          take: 1,
        },
      },
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
    });
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      kind: r.kind,
      fundId: r.fundId,
      isActive: r.isActive,
      activeTermId: r.terms[0]?.id ?? null,
      activeTermLabel: r.terms[0]?.label ?? null,
    }));
  }

  async findDirective(
    scope: TenantScope,
    directiveId: number,
  ): Promise<DirectiveRef | null> {
    const row = await this.prisma.directive.findFirst({
      where: this.scoped(scope, { id: directiveId }),
      select: {
        id: true,
        name: true,
        kind: true,
        fundId: true,
        isActive: true,
        terms: {
          where: { status: 'ACTIVE' },
          select: { id: true, label: true },
          take: 1,
        },
      },
    });
    if (!row) {
      return null;
    }
    return {
      id: row.id,
      name: row.name,
      kind: row.kind,
      fundId: row.fundId,
      isActive: row.isActive,
      activeTermId: row.terms[0]?.id ?? null,
      activeTermLabel: row.terms[0]?.label ?? null,
    };
  }

  async listActiveMembers(scope: TenantScope): Promise<MemberRef[]> {
    const rows = await this.prisma.member.findMany({
      where: {
        denominationId: scope.denominationId,
        congregationId: scope.requireCongregationId(),
        status: 'ACTIVE',
        deletedAt: null,
      },
      select: {
        id: true,
        person: {
          select: {
            firstName: true,
            lastName: true,
            secondLastName: true,
            fullName: true,
          },
        },
      },
    });
    return rows
      .map((r) => ({
        id: r.id,
        fullName:
          composeFullName(
            r.person.firstName,
            r.person.lastName,
            r.person.secondLastName,
          ) ||
          r.person.fullName ||
          `Miembro #${r.id}`,
      }))
      .sort((a, b) => compareSpanish(a.fullName, b.fullName));
  }

  async findMember(
    scope: TenantScope,
    memberId: number,
  ): Promise<MemberRef | null> {
    const row = await this.prisma.member.findFirst({
      where: {
        id: memberId,
        denominationId: scope.denominationId,
        congregationId: scope.requireCongregationId(),
        deletedAt: null,
      },
      select: {
        id: true,
        person: {
          select: {
            firstName: true,
            lastName: true,
            secondLastName: true,
            fullName: true,
          },
        },
      },
    });
    if (!row) {
      return null;
    }
    return {
      id: row.id,
      fullName:
        composeFullName(
          row.person.firstName,
          row.person.lastName,
          row.person.secondLastName,
        ) ||
        row.person.fullName ||
        `Miembro #${row.id}`,
    };
  }

  async findDirectiveTerm(
    scope: TenantScope,
    directiveId: number,
    termId: number,
  ): Promise<{ id: number } | null> {
    return this.prisma.directiveTerm.findFirst({
      where: this.scoped(scope, { id: termId, directiveId }),
      select: { id: true },
    });
  }
}

@Injectable()
export class PrismaBudgetLookupAdapter
  extends TenantScopedRepository
  implements BudgetLookupPort
{
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async listCommitteeLines(
    scope: TenantScope,
    year: number,
  ): Promise<BudgetLineRef[]> {
    const rows = await this.prisma.budgetLine.findMany({
      where: {
        denominationId: scope.denominationId,
        budget: {
          denominationId: scope.denominationId,
          congregationId: scope.requireCongregationId(),
          year,
          type: 'COMMITTEE',
        },
      },
      select: {
        id: true,
        fundId: true,
        annualAmount: true,
        fund: { select: { name: true } },
        account: { select: { code: true, name: true } },
        budget: { select: { year: true } },
      },
      orderBy: [{ fund: { name: 'asc' } }, { account: { code: 'asc' } }],
    });
    return rows.map((r) => ({
      id: r.id,
      year: r.budget.year,
      fundId: r.fundId,
      fundName: r.fund.name,
      accountCode: r.account.code,
      accountName: r.account.name,
      annualAmount: decimalToNumber(r.annualAmount),
    }));
  }

  async findCommitteeLine(
    scope: TenantScope,
    lineId: number,
  ): Promise<BudgetLineRef | null> {
    const row = await this.prisma.budgetLine.findFirst({
      where: {
        id: lineId,
        denominationId: scope.denominationId,
        budget: {
          denominationId: scope.denominationId,
          congregationId: scope.requireCongregationId(),
        },
      },
      select: {
        id: true,
        fundId: true,
        annualAmount: true,
        fund: { select: { name: true } },
        account: { select: { code: true, name: true } },
        budget: { select: { year: true } },
      },
    });
    if (!row) {
      return null;
    }
    return {
      id: row.id,
      year: row.budget.year,
      fundId: row.fundId,
      fundName: row.fund.name,
      accountCode: row.account.code,
      accountName: row.account.name,
      annualAmount: decimalToNumber(row.annualAmount),
    };
  }
}
