import { Injectable } from '@nestjs/common';
import {
  fromCents,
  signedCents,
  toCents,
} from '../../../common/accounting/accounting-rules.js';
import {
  decimalToNumber,
  parseIsoDate,
  toIsoDate,
  toIsoDateOrNull,
  toIsoDateTimeOrNull,
} from '../../../common/mappers/value-mappers.js';
import { formatMemberCode } from '../../../common/numbering/document-numbering.service.js';
import { composeFullName } from '../../../common/people/full-name.js';
import type { Transaction } from '../../../common/persistence/transaction.js';
import type { TenantScope } from '../../../common/tenancy/tenant-scope.js';
import { comparableText } from '../../../common/text/comparable-text.js';
import { clientOf } from '../../../infrastructure/prisma/prisma-transaction.js';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service.js';
import type { TemplateDirectiveRole } from '../../denominations/application/denomination-template.js';
import type {
  CreateDirectiveHandoverInput,
  DirectiveDetailView,
  DirectiveHandoverView,
  DirectiveKindValue,
  DirectiveMemberCandidateView,
  DirectiveMemberStatusValue,
  DirectiveMemberView,
  DirectiveRoleView,
  DirectiveSummaryView,
  DirectiveTermStatusValue,
  DirectiveTermView,
} from '../application/governance.models.js';
import type {
  ActiveMemberInfo,
  DirectiveMemberRecord,
  DirectiveRecord,
  DirectiveTermRecord,
  FundInfo,
  GovernanceRepository,
} from '../application/ports/governance.ports.js';

interface PersonLabelInput {
  readonly firstName: string | null;
  readonly lastName: string | null;
  readonly secondLastName: string | null;
  readonly fullName: string | null;
}

function personDisplayName(person: PersonLabelInput): string {
  return (
    composeFullName(
      person.firstName,
      person.lastName,
      person.secondLastName,
    ) ||
    person.fullName ||
    'Sin nombre'
  );
}

function maskDoc(
  typeCode: string | null | undefined,
  documentNumber: string | null | undefined,
): string | null {
  if (!documentNumber) {
    return null;
  }
  return [typeCode, '····', documentNumber.slice(-4)].filter(Boolean).join(' ');
}

function activeMemberCode(
  entries: readonly {
    memberNumber: number;
    endedOn: Date | null;
    congregation: { code: string };
  }[],
): string | null {
  const active = entries.find((entry) => entry.endedOn === null) ?? entries[0];
  return active
    ? formatMemberCode(active.congregation.code, active.memberNumber)
    : null;
}

@Injectable()
export class PrismaGovernanceRepository implements GovernanceRepository {
  constructor(private readonly prisma: PrismaService) {}

  async ensureDefaultRoles(
    denominationId: number,
    defaults: readonly TemplateDirectiveRole[],
  ): Promise<void> {
    const count = await this.prisma.directiveRole.count({
      where: { denominationId },
    });
    if (count > 0 || defaults.length === 0) {
      return;
    }
    await this.prisma.directiveRole.createMany({
      data: defaults.map((role) => ({ denominationId, ...role })),
      skipDuplicates: true,
    });
  }

  async listRoles(scope: TenantScope): Promise<DirectiveRoleView[]> {
    return this.prisma.directiveRole.findMany({
      where: { denominationId: scope.denominationId },
      orderBy: [{ displayOrder: 'asc' }, { id: 'asc' }],
    });
  }

  findRole(
    scope: TenantScope,
    id: number,
    transaction?: Transaction,
  ): Promise<DirectiveRoleView | null> {
    return clientOf(this.prisma, transaction).directiveRole.findFirst({
      where: { id, denominationId: scope.denominationId },
    });
  }

  createRole(
    scope: TenantScope,
    data: {
      code: string;
      name: string;
      isExclusive: boolean;
      displayOrder: number;
    },
    transaction: Transaction,
  ): Promise<DirectiveRoleView> {
    return clientOf(this.prisma, transaction).directiveRole.create({
      data: { denominationId: scope.denominationId, ...data },
    });
  }

  async searchMemberCandidates(
    scope: TenantScope,
    query: string,
    limit: number,
  ): Promise<DirectiveMemberCandidateView[]> {
    const congregationId = scope.requireCongregationId();
    const terms = query
      .trim()
      .split(/\s+/)
      .filter((term) => term.length > 0);
    if (terms.length === 0) {
      return [];
    }

    const rows = await this.prisma.member.findMany({
      where: {
        denominationId: scope.denominationId,
        congregationId,
        status: 'ACTIVE',
        deletedAt: null,
        AND: terms.map((term) => ({
          OR: [
            { person: { firstName: { contains: term } } },
            { person: { lastName: { contains: term } } },
            { person: { secondLastName: { contains: term } } },
            { person: { fullName: { contains: term } } },
            { person: { documentNumber: { endsWith: term } } },
          ],
        })),
      },
      take: limit,
      orderBy: [{ person: { lastName: 'asc' } }, { id: 'asc' }],
      select: {
        id: true,
        personId: true,
        person: {
          select: {
            firstName: true,
            lastName: true,
            secondLastName: true,
            fullName: true,
            documentNumber: true,
            documentType: { select: { code: true } },
          },
        },
        memberRegistryEntries: {
          orderBy: { id: 'desc' },
          take: 2,
          select: {
            memberNumber: true,
            endedOn: true,
            congregation: { select: { code: true } },
          },
        },
      },
    });

    return rows.map((row) => ({
      memberId: row.id,
      personId: row.personId,
      memberCode: activeMemberCode(row.memberRegistryEntries),
      fullName: personDisplayName(row.person),
      maskedDocument: maskDoc(
        row.person.documentType?.code,
        row.person.documentNumber,
      ),
    }));
  }

  async findActiveMember(
    scope: TenantScope,
    memberId: number,
    transaction: Transaction,
  ): Promise<ActiveMemberInfo | null> {
    const row = await clientOf(this.prisma, transaction).member.findFirst({
      where: {
        id: memberId,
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
    return row
      ? { memberId: row.id, fullName: personDisplayName(row.person) }
      : null;
  }

  async listDirectives(
    scope: TenantScope,
    asOfDate: string,
  ): Promise<DirectiveSummaryView[]> {
    const rows = await this.prisma.directive.findMany({
      where: scope.where(),
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        denominationId: true,
        congregationId: true,
        kind: true,
        name: true,
        description: true,
        fundId: true,
        isActive: true,
        congregation: { select: { name: true } },
        fund: { select: { id: true, name: true, congregationId: true } },
        terms: {
          where: { status: 'ACTIVE' },
          take: 1,
          select: {
            id: true,
            label: true,
            _count: {
              select: {
                members: { where: { status: { in: ['ACTIVE', 'INTERIM'] } } },
              },
            },
          },
        },
        _count: { select: { handovers: true } },
      },
    });

    const balances = new Map<string, number>();
    for (const row of rows) {
      if (row.fundId === null) {
        continue;
      }
      const key = `${row.congregationId}:${row.fundId}`;
      if (!balances.has(key)) {
        balances.set(
          key,
          await this.computeFundBalance(
            scope.forCongregation(row.congregationId),
            row.fundId,
            asOfDate,
          ),
        );
      }
    }

    return rows.map((row) => {
      const activeTerm = row.terms[0] ?? null;
      return {
        id: row.id,
        denominationId: row.denominationId,
        congregationId: row.congregationId,
        congregationName: row.congregation.name,
        kind: row.kind as DirectiveKindValue,
        name: row.name,
        description: row.description,
        fundId: row.fundId,
        fundName: row.fund?.name ?? null,
        fundIsLocal: row.fund?.congregationId === row.congregationId,
        fundCurrentBalance:
          row.fundId === null
            ? null
            : (balances.get(`${row.congregationId}:${row.fundId}`) ?? 0),
        isActive: row.isActive,
        activeTermId: activeTerm?.id ?? null,
        activeTermLabel: activeTerm?.label ?? null,
        activeMembersCount: activeTerm?._count.members ?? 0,
        handoversCount: row._count.handovers,
      };
    });
  }

  async findDirective(
    scope: TenantScope,
    id: number,
    transaction?: Transaction,
  ): Promise<DirectiveRecord | null> {
    const row = await clientOf(this.prisma, transaction).directive.findFirst({
      where: { id, ...scope.where() },
      select: {
        id: true,
        denominationId: true,
        congregationId: true,
        kind: true,
        name: true,
        description: true,
        fundId: true,
        isActive: true,
        fund: { select: { congregationId: true } },
      },
    });
    if (!row) {
      return null;
    }
    return {
      id: row.id,
      denominationId: row.denominationId,
      congregationId: row.congregationId,
      kind: row.kind as DirectiveKindValue,
      name: row.name,
      description: row.description,
      fundId: row.fundId,
      fundCongregationId: row.fund?.congregationId ?? null,
      isActive: row.isActive,
    };
  }

  async findDirectiveByName(
    scope: TenantScope,
    name: string,
    excludeId: number | null,
    transaction: Transaction,
  ): Promise<DirectiveRecord | null> {
    const rows = await clientOf(this.prisma, transaction).directive.findMany({
      where: {
        denominationId: scope.denominationId,
        congregationId: scope.requireCongregationId(),
        ...(excludeId === null ? {} : { id: { not: excludeId } }),
      },
      select: {
        id: true,
        denominationId: true,
        congregationId: true,
        kind: true,
        name: true,
        description: true,
        fundId: true,
        isActive: true,
        fund: { select: { congregationId: true } },
      },
    });
    const normalized = comparableText(name);
    const match = rows.find((row) => comparableText(row.name) === normalized);
    if (!match) {
      return null;
    }
    return {
      id: match.id,
      denominationId: match.denominationId,
      congregationId: match.congregationId,
      kind: match.kind as DirectiveKindValue,
      name: match.name,
      description: match.description,
      fundId: match.fundId,
      fundCongregationId: match.fund?.congregationId ?? null,
      isActive: match.isActive,
    };
  }

  async getDirectiveDetail(
    scope: TenantScope,
    id: number,
    asOfDate: string,
  ): Promise<DirectiveDetailView | null> {
    const row = await this.prisma.directive.findFirst({
      where: { id, ...scope.where() },
      select: {
        id: true,
        denominationId: true,
        congregationId: true,
        kind: true,
        name: true,
        description: true,
        fundId: true,
        isActive: true,
        congregation: { select: { name: true } },
        fund: { select: { id: true, name: true, congregationId: true } },
        terms: {
          orderBy: [{ startedOn: 'desc' }, { id: 'desc' }],
          select: {
            id: true,
            directiveId: true,
            label: true,
            startedOn: true,
            endedOn: true,
            status: true,
            electionDate: true,
            actaReference: true,
            notes: true,
            members: {
              orderBy: [
                { role: { displayOrder: 'asc' } },
                { startedOn: 'desc' },
                { id: 'desc' },
              ],
              select: {
                id: true,
                directiveTermId: true,
                memberId: true,
                roleId: true,
                startedOn: true,
                endedOn: true,
                status: true,
                changeReason: true,
                replacesMemberId: true,
                role: { select: { code: true, name: true, isExclusive: true } },
                member: {
                  select: {
                    person: {
                      select: {
                        firstName: true,
                        lastName: true,
                        secondLastName: true,
                        fullName: true,
                        documentNumber: true,
                        documentType: { select: { code: true } },
                      },
                    },
                    memberRegistryEntries: {
                      orderBy: { id: 'desc' },
                      take: 2,
                      select: {
                        memberNumber: true,
                        endedOn: true,
                        congregation: { select: { code: true } },
                      },
                    },
                  },
                },
                replacesMember: {
                  select: {
                    member: {
                      select: {
                        person: {
                          select: {
                            firstName: true,
                            lastName: true,
                            secondLastName: true,
                            fullName: true,
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        handovers: {
          orderBy: [{ handoverDate: 'desc' }, { id: 'desc' }],
          select: {
            id: true,
            directiveId: true,
            outgoingTermId: true,
            incomingTermId: true,
            handoverDate: true,
            deliveredBalance: true,
            status: true,
            outgoingLeaderName: true,
            incomingLeaderName: true,
            witnessName: true,
            observations: true,
            signedAt: true,
            outgoingTerm: { select: { label: true } },
            incomingTerm: { select: { label: true } },
          },
        },
      },
    });
    if (!row) {
      return null;
    }

    const fundBalance =
      row.fundId === null
        ? null
        : await this.computeFundBalance(
            scope.forCongregation(row.congregationId),
            row.fundId,
            asOfDate,
          );
    const activeTerm = row.terms.find((term) => term.status === 'ACTIVE') ?? null;

    return {
      id: row.id,
      denominationId: row.denominationId,
      congregationId: row.congregationId,
      congregationName: row.congregation.name,
      kind: row.kind as DirectiveKindValue,
      name: row.name,
      description: row.description,
      fundId: row.fundId,
      fundName: row.fund?.name ?? null,
      fundIsLocal: row.fund?.congregationId === row.congregationId,
      fundCurrentBalance: fundBalance,
      isActive: row.isActive,
      activeTermId: activeTerm?.id ?? null,
      activeTermLabel: activeTerm?.label ?? null,
      activeMembersCount: activeTerm
        ? activeTerm.members.filter(
            (m) => m.status === 'ACTIVE' || m.status === 'INTERIM',
          ).length
        : 0,
      handoversCount: row.handovers.length,
      terms: row.terms.map((term) => ({
        id: term.id,
        directiveId: term.directiveId,
        label: term.label,
        startedOn: toIsoDate(term.startedOn),
        endedOn: toIsoDateOrNull(term.endedOn),
        status: term.status as DirectiveTermStatusValue,
        electionDate: toIsoDateOrNull(term.electionDate),
        actaReference: term.actaReference,
        notes: term.notes,
        members: term.members.map((member) => ({
          id: member.id,
          directiveTermId: member.directiveTermId,
          memberId: member.memberId,
          memberCode: activeMemberCode(member.member.memberRegistryEntries),
          memberName: personDisplayName(member.member.person),
          maskedDocument: maskDoc(
            member.member.person.documentType?.code,
            member.member.person.documentNumber,
          ),
          roleId: member.roleId,
          roleCode: member.role.code,
          roleName: member.role.name,
          isExclusiveRole: member.role.isExclusive,
          startedOn: toIsoDate(member.startedOn),
          endedOn: toIsoDateOrNull(member.endedOn),
          status: member.status as DirectiveMemberStatusValue,
          changeReason: member.changeReason,
          replacesMemberId: member.replacesMemberId,
          replacesMemberName: member.replacesMember
            ? personDisplayName(member.replacesMember.member.person)
            : null,
        })),
      })),
      handovers: row.handovers.map((handover) => ({
        id: handover.id,
        directiveId: handover.directiveId,
        outgoingTermId: handover.outgoingTermId,
        outgoingTermLabel: handover.outgoingTerm?.label ?? null,
        incomingTermId: handover.incomingTermId,
        incomingTermLabel: handover.incomingTerm.label,
        handoverDate: toIsoDate(handover.handoverDate),
        deliveredBalance: decimalToNumber(handover.deliveredBalance),
        status: handover.status,
        outgoingLeaderName: handover.outgoingLeaderName,
        incomingLeaderName: handover.incomingLeaderName,
        witnessName: handover.witnessName,
        observations: handover.observations,
        signedAt: toIsoDateTimeOrNull(handover.signedAt),
      })),
    };
  }

  async findVisibleFund(
    scope: TenantScope,
    fundId: number,
    transaction: Transaction,
  ): Promise<FundInfo | null> {
    const congregationId = scope.requireCongregationId();
    const row = await clientOf(this.prisma, transaction).fund.findFirst({
      where: {
        id: fundId,
        denominationId: scope.denominationId,
        OR: [{ congregationId: null }, { congregationId }],
      },
      select: {
        id: true,
        name: true,
        congregationId: true,
        directives: {
          where: { congregationId },
          select: { id: true },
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
      congregationId: row.congregationId,
      linkedDirectiveId: row.directives[0]?.id ?? null,
    };
  }

  async hasVisibleFundName(
    scope: TenantScope,
    name: string,
    excludeFundId: number | null,
    transaction: Transaction,
  ): Promise<boolean> {
    const congregationId = scope.requireCongregationId();
    const rows = await clientOf(this.prisma, transaction).fund.findMany({
      where: {
        denominationId: scope.denominationId,
        OR: [{ congregationId: null }, { congregationId }],
        ...(excludeFundId === null ? {} : { id: { not: excludeFundId } }),
      },
      select: { name: true },
    });
    const target = comparableText(name);
    return rows.some((row) => comparableText(row.name) === target);
  }

  async hasClosedPeriodsInYear(
    scope: TenantScope,
    year: number,
    transaction: Transaction,
  ): Promise<boolean> {
    const count = await clientOf(
      this.prisma,
      transaction,
    ).accountingPeriod.count({
      where: {
        denominationId: scope.denominationId,
        congregationId: scope.requireCongregationId(),
        year,
        status: 'CLOSED',
      },
    });
    return count > 0;
  }

  async createLocalFund(
    scope: TenantScope,
    data: {
      name: string;
      isActive: boolean;
      openingBalance: number | null;
      year: number;
      createdById: number;
    },
    transaction: Transaction,
  ): Promise<{ id: number; name: string }> {
    const congregationId = scope.requireCongregationId();
    const client = clientOf(this.prisma, transaction);
    const created = await client.fund.create({
      data: {
        denominationId: scope.denominationId,
        congregationId,
        scopeKey: `C:${congregationId}`,
        name: data.name,
        isActive: data.isActive,
      },
      select: { id: true, name: true },
    });
    if (data.openingBalance !== null) {
      await client.fundOpeningBalance.create({
        data: {
          denominationId: scope.denominationId,
          congregationId,
          fundId: created.id,
          year: data.year,
          amount: data.openingBalance,
          source: 'INITIAL_ONBOARDING',
          createdById: data.createdById,
        },
      });
    }
    return created;
  }

  async renameFund(
    scope: TenantScope,
    fundId: number,
    name: string,
    transaction: Transaction,
  ): Promise<void> {
    await clientOf(this.prisma, transaction).fund.updateMany({
      where: {
        id: fundId,
        denominationId: scope.denominationId,
        congregationId: scope.requireCongregationId(),
      },
      data: { name },
    });
  }

  async computeFundBalance(
    scope: TenantScope,
    fundId: number,
    asOfDate: string,
    transaction?: Transaction,
  ): Promise<number> {
    const congregationId = scope.requireCongregationId();
    const year = Number(asOfDate.slice(0, 4));
    const client = clientOf(this.prisma, transaction);
    const [opening, movements] = await Promise.all([
      client.fundOpeningBalance.findUnique({
        where: {
          congregationId_fundId_year: { congregationId, fundId, year },
        },
        select: { amount: true },
      }),
      client.cashTransaction.groupBy({
        by: ['direction'],
        where: {
          denominationId: scope.denominationId,
          congregationId,
          fundId,
          postedOn: {
            gte: parseIsoDate(`${year}-01-01`),
            lte: parseIsoDate(asOfDate),
          },
        },
        _sum: { amount: true },
      }),
    ]);

    let cents = opening ? toCents(decimalToNumber(opening.amount)) : 0;
    for (const row of movements) {
      const moved = row._sum.amount ? decimalToNumber(row._sum.amount) : 0;
      cents += signedCents(row.direction, toCents(moved));
    }
    return fromCents(cents);
  }

  async createDirective(
    scope: TenantScope,
    data: {
      kind: DirectiveKindValue;
      name: string;
      description: string | null;
      fundId: number | null;
      isActive: boolean;
    },
    transaction: Transaction,
  ): Promise<DirectiveRecord> {
    const row = await clientOf(this.prisma, transaction).directive.create({
      data: {
        denominationId: scope.denominationId,
        congregationId: scope.requireCongregationId(),
        ...data,
      },
      select: {
        id: true,
        denominationId: true,
        congregationId: true,
        kind: true,
        name: true,
        description: true,
        fundId: true,
        isActive: true,
        fund: { select: { congregationId: true } },
      },
    });
    return {
      id: row.id,
      denominationId: row.denominationId,
      congregationId: row.congregationId,
      kind: row.kind as DirectiveKindValue,
      name: row.name,
      description: row.description,
      fundId: row.fundId,
      fundCongregationId: row.fund?.congregationId ?? null,
      isActive: row.isActive,
    };
  }

  async updateDirective(
    scope: TenantScope,
    id: number,
    data: {
      kind: DirectiveKindValue;
      name: string;
      description: string | null;
      fundId: number | null;
      isActive: boolean;
    },
    transaction: Transaction,
  ): Promise<DirectiveRecord> {
    const row = await clientOf(this.prisma, transaction).directive.update({
      where: {
        denominationId_congregationId_id: {
          denominationId: scope.denominationId,
          congregationId: scope.requireCongregationId(),
          id,
        },
      },
      data,
      select: {
        id: true,
        denominationId: true,
        congregationId: true,
        kind: true,
        name: true,
        description: true,
        fundId: true,
        isActive: true,
        fund: { select: { congregationId: true } },
      },
    });
    return {
      id: row.id,
      denominationId: row.denominationId,
      congregationId: row.congregationId,
      kind: row.kind as DirectiveKindValue,
      name: row.name,
      description: row.description,
      fundId: row.fundId,
      fundCongregationId: row.fund?.congregationId ?? null,
      isActive: row.isActive,
    };
  }

  async findTerm(
    scope: TenantScope,
    directiveId: number,
    termId: number,
    transaction?: Transaction,
  ): Promise<DirectiveTermRecord | null> {
    const row = await clientOf(this.prisma, transaction).directiveTerm.findFirst({
      where: {
        id: termId,
        directiveId,
        denominationId: scope.denominationId,
        congregationId: scope.requireCongregationId(),
      },
    });
    if (!row) {
      return null;
    }
    return {
      id: row.id,
      denominationId: row.denominationId,
      congregationId: row.congregationId,
      directiveId: row.directiveId,
      label: row.label,
      startedOn: toIsoDate(row.startedOn),
      endedOn: toIsoDateOrNull(row.endedOn),
      status: row.status as DirectiveTermStatusValue,
    };
  }

  async findActiveTerm(
    scope: TenantScope,
    directiveId: number,
    transaction: Transaction,
  ): Promise<DirectiveTermRecord | null> {
    const row = await clientOf(this.prisma, transaction).directiveTerm.findFirst({
      where: {
        directiveId,
        denominationId: scope.denominationId,
        congregationId: scope.requireCongregationId(),
        status: 'ACTIVE',
      },
    });
    if (!row) {
      return null;
    }
    return {
      id: row.id,
      denominationId: row.denominationId,
      congregationId: row.congregationId,
      directiveId: row.directiveId,
      label: row.label,
      startedOn: toIsoDate(row.startedOn),
      endedOn: toIsoDateOrNull(row.endedOn),
      status: row.status as DirectiveTermStatusValue,
    };
  }

  async createActiveTerm(
    scope: TenantScope,
    directiveId: number,
    data: {
      label: string;
      startedOn: string;
      electionDate: string | null;
      actaReference: string | null;
      notes: string | null;
      createdById: number;
    },
    transaction: Transaction,
  ): Promise<DirectiveTermView> {
    const row = await clientOf(this.prisma, transaction).directiveTerm.create({
      data: {
        denominationId: scope.denominationId,
        congregationId: scope.requireCongregationId(),
        directiveId,
        label: data.label,
        startedOn: parseIsoDate(data.startedOn),
        status: 'ACTIVE',
        activeKey: true,
        electionDate: data.electionDate ? parseIsoDate(data.electionDate) : null,
        actaReference: data.actaReference,
        notes: data.notes,
        createdById: data.createdById,
      },
    });
    return {
      id: row.id,
      directiveId: row.directiveId,
      label: row.label,
      startedOn: toIsoDate(row.startedOn),
      endedOn: null,
      status: 'ACTIVE',
      electionDate: toIsoDateOrNull(row.electionDate),
      actaReference: row.actaReference,
      notes: row.notes,
      members: [],
    };
  }

  async closeTerm(
    scope: TenantScope,
    termId: number,
    endedOn: string,
    _closedById: number,
    transaction: Transaction,
  ): Promise<void> {
    await clientOf(this.prisma, transaction).directiveTerm.updateMany({
      where: {
        id: termId,
        denominationId: scope.denominationId,
        congregationId: scope.requireCongregationId(),
      },
      data: {
        status: 'CLOSED',
        endedOn: parseIsoDate(endedOn),
        activeKey: null,
      },
    });
  }

  async findMemberAssignment(
    scope: TenantScope,
    directiveId: number,
    assignmentId: number,
    transaction: Transaction,
  ): Promise<DirectiveMemberRecord | null> {
    const row = await clientOf(
      this.prisma,
      transaction,
    ).directiveMember.findFirst({
      where: {
        id: assignmentId,
        denominationId: scope.denominationId,
        congregationId: scope.requireCongregationId(),
        directiveTerm: { directiveId },
      },
      include: { directiveTerm: { select: { directiveId: true } } },
    });
    if (!row) {
      return null;
    }
    return {
      id: row.id,
      directiveTermId: row.directiveTermId,
      directiveId: row.directiveTerm.directiveId,
      memberId: row.memberId,
      roleId: row.roleId,
      startedOn: toIsoDate(row.startedOn),
      endedOn: toIsoDateOrNull(row.endedOn),
      status: row.status as DirectiveMemberStatusValue,
    };
  }

  async listActiveAssignments(
    scope: TenantScope,
    termId: number,
    transaction: Transaction,
  ): Promise<DirectiveMemberRecord[]> {
    const rows = await clientOf(
      this.prisma,
      transaction,
    ).directiveMember.findMany({
      where: {
        directiveTermId: termId,
        denominationId: scope.denominationId,
        congregationId: scope.requireCongregationId(),
        status: { in: ['ACTIVE', 'INTERIM'] },
      },
      include: { directiveTerm: { select: { directiveId: true } } },
    });
    return rows.map((row) => ({
      id: row.id,
      directiveTermId: row.directiveTermId,
      directiveId: row.directiveTerm.directiveId,
      memberId: row.memberId,
      roleId: row.roleId,
      startedOn: toIsoDate(row.startedOn),
      endedOn: toIsoDateOrNull(row.endedOn),
      status: row.status as DirectiveMemberStatusValue,
    }));
  }

  async createMemberAssignment(
    scope: TenantScope,
    data: {
      directiveTermId: number;
      memberId: number;
      roleId: number;
      startedOn: string;
      status: 'ACTIVE' | 'INTERIM';
      changeReason: string | null;
      replacesMemberId: number | null;
      exclusiveRoleKey: number | null;
      createdById: number;
    },
    transaction: Transaction,
  ): Promise<DirectiveMemberView> {
    const row = await clientOf(this.prisma, transaction).directiveMember.create({
      data: {
        denominationId: scope.denominationId,
        congregationId: scope.requireCongregationId(),
        directiveTermId: data.directiveTermId,
        memberId: data.memberId,
        roleId: data.roleId,
        startedOn: parseIsoDate(data.startedOn),
        status: data.status,
        changeReason: data.changeReason,
        replacesMemberId: data.replacesMemberId,
        activeKey: true,
        exclusiveRoleKey: data.exclusiveRoleKey,
        createdById: data.createdById,
      },
      select: {
        id: true,
        directiveTermId: true,
        memberId: true,
        roleId: true,
        startedOn: true,
        endedOn: true,
        status: true,
        changeReason: true,
        replacesMemberId: true,
        role: { select: { code: true, name: true, isExclusive: true } },
        member: {
          select: {
            person: {
              select: {
                firstName: true,
                lastName: true,
                secondLastName: true,
                fullName: true,
                documentNumber: true,
                documentType: { select: { code: true } },
              },
            },
            memberRegistryEntries: {
              orderBy: { id: 'desc' },
              take: 2,
              select: {
                memberNumber: true,
                endedOn: true,
                congregation: { select: { code: true } },
              },
            },
          },
        },
        replacesMember: {
          select: {
            member: {
              select: {
                person: {
                  select: {
                    firstName: true,
                    lastName: true,
                    secondLastName: true,
                    fullName: true,
                  },
                },
              },
            },
          },
        },
      },
    });
    return {
      id: row.id,
      directiveTermId: row.directiveTermId,
      memberId: row.memberId,
      memberCode: activeMemberCode(row.member.memberRegistryEntries),
      memberName: personDisplayName(row.member.person),
      maskedDocument: maskDoc(
        row.member.person.documentType?.code,
        row.member.person.documentNumber,
      ),
      roleId: row.roleId,
      roleCode: row.role.code,
      roleName: row.role.name,
      isExclusiveRole: row.role.isExclusive,
      startedOn: toIsoDate(row.startedOn),
      endedOn: toIsoDateOrNull(row.endedOn),
      status: row.status as DirectiveMemberStatusValue,
      changeReason: row.changeReason,
      replacesMemberId: row.replacesMemberId,
      replacesMemberName: row.replacesMember
        ? personDisplayName(row.replacesMember.member.person)
        : null,
    };
  }

  async closeMemberAssignment(
    scope: TenantScope,
    assignmentId: number,
    data: {
      status: DirectiveMemberStatusValue;
      endedOn: string;
      changeReason: string | null;
      closedById: number;
    },
    transaction: Transaction,
  ): Promise<void> {
    await clientOf(this.prisma, transaction).directiveMember.updateMany({
      where: {
        id: assignmentId,
        denominationId: scope.denominationId,
        congregationId: scope.requireCongregationId(),
      },
      data: {
        status: data.status,
        endedOn: parseIsoDate(data.endedOn),
        changeReason: data.changeReason,
        closedById: data.closedById,
        activeKey: null,
        exclusiveRoleKey: null,
      },
    });
  }

  async listHandovers(
    scope: TenantScope,
    directiveId: number,
  ): Promise<DirectiveHandoverView[]> {
    const rows = await this.prisma.directiveHandover.findMany({
      where: { directiveId, ...scope.where() },
      orderBy: [{ handoverDate: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        directiveId: true,
        outgoingTermId: true,
        incomingTermId: true,
        handoverDate: true,
        deliveredBalance: true,
        status: true,
        outgoingLeaderName: true,
        incomingLeaderName: true,
        witnessName: true,
        observations: true,
        signedAt: true,
        outgoingTerm: { select: { label: true } },
        incomingTerm: { select: { label: true } },
      },
    });
    return rows.map((row) => ({
      id: row.id,
      directiveId: row.directiveId,
      outgoingTermId: row.outgoingTermId,
      outgoingTermLabel: row.outgoingTerm?.label ?? null,
      incomingTermId: row.incomingTermId,
      incomingTermLabel: row.incomingTerm.label,
      handoverDate: toIsoDate(row.handoverDate),
      deliveredBalance: decimalToNumber(row.deliveredBalance),
      status: row.status,
      outgoingLeaderName: row.outgoingLeaderName,
      incomingLeaderName: row.incomingLeaderName,
      witnessName: row.witnessName,
      observations: row.observations,
      signedAt: toIsoDateTimeOrNull(row.signedAt),
    }));
  }

  async findHandover(
    scope: TenantScope,
    directiveId: number,
    handoverId: number,
    transaction: Transaction,
  ): Promise<DirectiveHandoverView | null> {
    const row = await clientOf(
      this.prisma,
      transaction,
    ).directiveHandover.findFirst({
      where: {
        id: handoverId,
        directiveId,
        denominationId: scope.denominationId,
        congregationId: scope.requireCongregationId(),
      },
      select: {
        id: true,
        directiveId: true,
        outgoingTermId: true,
        incomingTermId: true,
        handoverDate: true,
        deliveredBalance: true,
        status: true,
        outgoingLeaderName: true,
        incomingLeaderName: true,
        witnessName: true,
        observations: true,
        signedAt: true,
        outgoingTerm: { select: { label: true } },
        incomingTerm: { select: { label: true } },
      },
    });
    if (!row) {
      return null;
    }
    return {
      id: row.id,
      directiveId: row.directiveId,
      outgoingTermId: row.outgoingTermId,
      outgoingTermLabel: row.outgoingTerm?.label ?? null,
      incomingTermId: row.incomingTermId,
      incomingTermLabel: row.incomingTerm.label,
      handoverDate: toIsoDate(row.handoverDate),
      deliveredBalance: decimalToNumber(row.deliveredBalance),
      status: row.status,
      outgoingLeaderName: row.outgoingLeaderName,
      incomingLeaderName: row.incomingLeaderName,
      witnessName: row.witnessName,
      observations: row.observations,
      signedAt: toIsoDateTimeOrNull(row.signedAt),
    };
  }

  async createHandover(
    scope: TenantScope,
    directiveId: number,
    data: CreateDirectiveHandoverInput & {
      deliveredBalance: number;
      createdById: number;
    },
    transaction: Transaction,
  ): Promise<DirectiveHandoverView> {
    const row = await clientOf(
      this.prisma,
      transaction,
    ).directiveHandover.create({
      data: {
        denominationId: scope.denominationId,
        congregationId: scope.requireCongregationId(),
        directiveId,
        outgoingTermId: data.outgoingTermId,
        incomingTermId: data.incomingTermId,
        handoverDate: parseIsoDate(data.handoverDate),
        deliveredBalance: data.deliveredBalance,
        status: 'DRAFT',
        outgoingLeaderName: data.outgoingLeaderName,
        incomingLeaderName: data.incomingLeaderName,
        witnessName: data.witnessName,
        observations: data.observations,
        createdById: data.createdById,
      },
      select: {
        id: true,
        directiveId: true,
        outgoingTermId: true,
        incomingTermId: true,
        handoverDate: true,
        deliveredBalance: true,
        status: true,
        outgoingLeaderName: true,
        incomingLeaderName: true,
        witnessName: true,
        observations: true,
        signedAt: true,
        outgoingTerm: { select: { label: true } },
        incomingTerm: { select: { label: true } },
      },
    });
    return {
      id: row.id,
      directiveId: row.directiveId,
      outgoingTermId: row.outgoingTermId,
      outgoingTermLabel: row.outgoingTerm?.label ?? null,
      incomingTermId: row.incomingTermId,
      incomingTermLabel: row.incomingTerm.label,
      handoverDate: toIsoDate(row.handoverDate),
      deliveredBalance: decimalToNumber(row.deliveredBalance),
      status: row.status,
      outgoingLeaderName: row.outgoingLeaderName,
      incomingLeaderName: row.incomingLeaderName,
      witnessName: row.witnessName,
      observations: row.observations,
      signedAt: toIsoDateTimeOrNull(row.signedAt),
    };
  }

  async signHandover(
    scope: TenantScope,
    handoverId: number,
    signedAt: Date,
    transaction: Transaction,
  ): Promise<DirectiveHandoverView> {
    const client = clientOf(this.prisma, transaction);
    const congregationId = scope.requireCongregationId();
    await client.directiveHandover.updateMany({
      where: {
        id: handoverId,
        denominationId: scope.denominationId,
        congregationId,
      },
      data: { status: 'SIGNED', signedAt },
    });
    const row = await client.directiveHandover.findFirstOrThrow({
      where: {
        id: handoverId,
        denominationId: scope.denominationId,
        congregationId,
      },
      select: {
        id: true,
        directiveId: true,
        outgoingTermId: true,
        incomingTermId: true,
        handoverDate: true,
        deliveredBalance: true,
        status: true,
        outgoingLeaderName: true,
        incomingLeaderName: true,
        witnessName: true,
        observations: true,
        signedAt: true,
        outgoingTerm: { select: { label: true } },
        incomingTerm: { select: { label: true } },
      },
    });
    return {
      id: row.id,
      directiveId: row.directiveId,
      outgoingTermId: row.outgoingTermId,
      outgoingTermLabel: row.outgoingTerm?.label ?? null,
      incomingTermId: row.incomingTermId,
      incomingTermLabel: row.incomingTerm.label,
      handoverDate: toIsoDate(row.handoverDate),
      deliveredBalance: decimalToNumber(row.deliveredBalance),
      status: row.status,
      outgoingLeaderName: row.outgoingLeaderName,
      incomingLeaderName: row.incomingLeaderName,
      witnessName: row.witnessName,
      observations: row.observations,
      signedAt: toIsoDateTimeOrNull(row.signedAt),
    };
  }
}
