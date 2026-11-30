import {
  FakeAuditRecorder,
  FakeTransactionRunner,
  FixedClock,
  contextFor,
} from '../../../../test/support/accounting-doubles.js';
import {
  TENANT_A,
  TENANT_A_SIBLING,
  TENANT_B,
} from '../../../../test/support/tenants.js';
import type { TenantScope } from '../../../common/tenancy/tenant-scope.js';
import type { TemplateDirectiveRole } from '../../denominations/application/denomination-template.js';
import { DirectiveLifecycleService } from './directive-lifecycle.service.js';
import { DirectiveRolesService } from './directive-roles.service.js';
import { DirectivesService } from './directives.service.js';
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
} from './governance.models.js';
import type {
  ActiveMemberInfo,
  DirectiveMemberRecord,
  DirectiveRecord,
  DirectiveTermRecord,
  FundInfo,
  GovernanceRepository,
} from './ports/governance.ports.js';

interface StoredFund {
  id: number;
  denominationId: number;
  congregationId: number | null;
  name: string;
  isActive: boolean;
  openingByKey: Map<string, number>;
  balanceByKey: Map<string, number>;
}

interface StoredDirective {
  id: number;
  denominationId: number;
  congregationId: number;
  kind: DirectiveKindValue;
  name: string;
  description: string | null;
  fundId: number | null;
  isActive: boolean;
}

interface StoredTerm {
  id: number;
  denominationId: number;
  congregationId: number;
  directiveId: number;
  label: string;
  startedOn: string;
  endedOn: string | null;
  status: DirectiveTermStatusValue;
  electionDate: string | null;
  actaReference: string | null;
  notes: string | null;
}

interface StoredMemberAssignment {
  id: number;
  denominationId: number;
  congregationId: number;
  directiveTermId: number;
  memberId: number;
  roleId: number;
  startedOn: string;
  endedOn: string | null;
  status: DirectiveMemberStatusValue;
  changeReason: string | null;
  replacesMemberId: number | null;
}

interface StoredHandover {
  id: number;
  denominationId: number;
  congregationId: number;
  directiveId: number;
  outgoingTermId: number | null;
  incomingTermId: number;
  handoverDate: string;
  deliveredBalance: number;
  status: 'DRAFT' | 'SIGNED';
  outgoingLeaderName: string | null;
  incomingLeaderName: string | null;
  witnessName: string | null;
  observations: string | null;
  signedAt: string | null;
}

class InMemoryGovernanceRepository implements GovernanceRepository {
  roles: DirectiveRoleView[] = [];
  funds: StoredFund[] = [];
  directives: StoredDirective[] = [];
  terms: StoredTerm[] = [];
  assignments: StoredMemberAssignment[] = [];
  handovers: StoredHandover[] = [];
  members: Array<{
    id: number;
    denominationId: number;
    congregationId: number;
    fullName: string;
    memberCode: string;
    maskedDocument: string;
  }> = [
    {
      id: 101,
      denominationId: 1,
      congregationId: 10,
      fullName: 'Carlos Alberto Pérez',
      memberCode: 'SC-0001',
      maskedDocument: 'CC ···· 1001',
    },
    {
      id: 102,
      denominationId: 1,
      congregationId: 10,
      fullName: 'María Fernanda Gómez',
      memberCode: 'SC-0002',
      maskedDocument: 'CC ···· 1002',
    },
    {
      id: 103,
      denominationId: 1,
      congregationId: 10,
      fullName: 'Andrés Felipe Ruiz',
      memberCode: 'SC-0003',
      maskedDocument: 'CC ···· 1003',
    },
    {
      id: 201,
      denominationId: 1,
      congregationId: 11,
      fullName: 'Lucía Díaz',
      memberCode: 'SN-0001',
      maskedDocument: 'CC ···· 2001',
    },
  ];
  closedYears = new Set<string>();
  private seq = 1;

  async ensureDefaultRoles(
    denominationId: number,
    defaults: readonly TemplateDirectiveRole[],
  ): Promise<void> {
    if (this.roles.some((r) => r.denominationId === denominationId)) {
      return;
    }
    for (const def of defaults) {
      this.roles.push({
        id: this.seq++,
        denominationId,
        code: def.code,
        name: def.name,
        isExclusive: def.isExclusive,
        displayOrder: def.displayOrder,
        isActive: true,
      });
    }
  }

  listRoles(scope: TenantScope): Promise<DirectiveRoleView[]> {
    return Promise.resolve(
      this.roles.filter((r) => r.denominationId === scope.denominationId),
    );
  }

  findRole(
    scope: TenantScope,
    id: number,
  ): Promise<DirectiveRoleView | null> {
    return Promise.resolve(
      this.roles.find(
        (r) => r.id === id && r.denominationId === scope.denominationId,
      ) ?? null,
    );
  }

  createRole(
    scope: TenantScope,
    data: {
      code: string;
      name: string;
      isExclusive: boolean;
      displayOrder: number;
    },
  ): Promise<DirectiveRoleView> {
    const role: DirectiveRoleView = {
      id: this.seq++,
      denominationId: scope.denominationId,
      ...data,
      isActive: true,
    };
    this.roles.push(role);
    return Promise.resolve(role);
  }

  searchMemberCandidates(
    scope: TenantScope,
    query: string,
    limit: number,
  ): Promise<DirectiveMemberCandidateView[]> {
    const congId = scope.requireCongregationId();
    const needle = query.toLowerCase();
    return Promise.resolve(
      this.members
        .filter(
          (m) =>
            m.denominationId === scope.denominationId &&
            m.congregationId === congId &&
            m.fullName.toLowerCase().includes(needle),
        )
        .slice(0, limit)
        .map((m) => ({
          memberId: m.id,
          personId: m.id,
          memberCode: m.memberCode,
          fullName: m.fullName,
          maskedDocument: m.maskedDocument,
        })),
    );
  }

  findActiveMember(
    scope: TenantScope,
    memberId: number,
  ): Promise<ActiveMemberInfo | null> {
    const found = this.members.find(
      (m) =>
        m.id === memberId &&
        m.denominationId === scope.denominationId &&
        m.congregationId === scope.requireCongregationId(),
    );
    return Promise.resolve(
      found ? { memberId: found.id, fullName: found.fullName } : null,
    );
  }

  listDirectives(scope: TenantScope): Promise<DirectiveSummaryView[]> {
    return Promise.resolve(
      this.directives
        .filter(
          (d) =>
            d.denominationId === scope.denominationId &&
            (scope.congregationId === null ||
              d.congregationId === scope.congregationId),
        )
        .map((d) => {
          const fund = this.funds.find((f) => f.id === d.fundId) ?? null;
          const activeTerm =
            this.terms.find(
              (t) => t.directiveId === d.id && t.status === 'ACTIVE',
            ) ?? null;
          const activeCount = activeTerm
            ? this.assignments.filter(
                (a) =>
                  a.directiveTermId === activeTerm.id &&
                  (a.status === 'ACTIVE' || a.status === 'INTERIM'),
              ).length
            : 0;
          return {
            id: d.id,
            denominationId: d.denominationId,
            congregationId: d.congregationId,
            congregationName: `Sede ${d.congregationId}`,
            kind: d.kind,
            name: d.name,
            description: d.description,
            fundId: d.fundId,
            fundName: fund?.name ?? null,
            fundIsLocal: fund?.congregationId === d.congregationId,
            fundCurrentBalance: fund
              ? (fund.balanceByKey.get(`${d.congregationId}`) ??
                fund.openingByKey.get(`${d.congregationId}:2026`) ??
                0)
              : null,
            isActive: d.isActive,
            activeTermId: activeTerm?.id ?? null,
            activeTermLabel: activeTerm?.label ?? null,
            activeMembersCount: activeCount,
            handoversCount: this.handovers.filter((h) => h.directiveId === d.id)
              .length,
          };
        }),
    );
  }

  findDirective(scope: TenantScope, id: number): Promise<DirectiveRecord | null> {
    const found = this.directives.find(
      (d) =>
        d.id === id &&
        d.denominationId === scope.denominationId &&
        (scope.congregationId === null ||
          d.congregationId === scope.congregationId),
    );
    if (!found) {
      return Promise.resolve(null);
    }
    const fund = this.funds.find((f) => f.id === found.fundId) ?? null;
    return Promise.resolve({
      ...found,
      fundCongregationId: fund?.congregationId ?? null,
    });
  }

  findDirectiveByName(
    scope: TenantScope,
    name: string,
    excludeId: number | null,
  ): Promise<DirectiveRecord | null> {
    const found = this.directives.find(
      (d) =>
        d.denominationId === scope.denominationId &&
        d.congregationId === scope.requireCongregationId() &&
        d.id !== excludeId &&
        d.name.toLowerCase() === name.trim().toLowerCase(),
    );
    return Promise.resolve(
      found ? { ...found, fundCongregationId: null } : null,
    );
  }

  async getDirectiveDetail(
    scope: TenantScope,
    id: number,
  ): Promise<DirectiveDetailView | null> {
    const list = await this.listDirectives(scope);
    const summary = list.find((item) => item.id === id);
    if (!summary) {
      return null;
    }
    const directiveTerms = this.terms
      .filter((t) => t.directiveId === id)
      .map((term): DirectiveTermView => ({
        id: term.id,
        directiveId: term.directiveId,
        label: term.label,
        startedOn: term.startedOn,
        endedOn: term.endedOn,
        status: term.status,
        electionDate: term.electionDate,
        actaReference: term.actaReference,
        notes: term.notes,
        members: this.assignments
          .filter((a) => a.directiveTermId === term.id)
          .map((a) => this.toMemberView(a)),
      }));
    const directiveHandovers = this.handovers
      .filter((h) => h.directiveId === id)
      .map((h) => this.toHandoverView(h));
    return {
      ...summary,
      terms: directiveTerms,
      handovers: directiveHandovers,
    };
  }

  findVisibleFund(scope: TenantScope, fundId: number): Promise<FundInfo | null> {
    const congId = scope.requireCongregationId();
    const fund = this.funds.find(
      (f) =>
        f.id === fundId &&
        f.denominationId === scope.denominationId &&
        (f.congregationId === null || f.congregationId === congId),
    );
    if (!fund) {
      return Promise.resolve(null);
    }
    const linked = this.directives.find(
      (d) => d.congregationId === congId && d.fundId === fund.id,
    );
    return Promise.resolve({
      id: fund.id,
      name: fund.name,
      congregationId: fund.congregationId,
      linkedDirectiveId: linked?.id ?? null,
    });
  }

  hasVisibleFundName(
    scope: TenantScope,
    name: string,
    excludeFundId: number | null,
  ): Promise<boolean> {
    const congId = scope.requireCongregationId();
    return Promise.resolve(
      this.funds.some(
        (f) =>
          f.denominationId === scope.denominationId &&
          (f.congregationId === null || f.congregationId === congId) &&
          f.id !== excludeFundId &&
          f.name.toLowerCase() === name.trim().toLowerCase(),
      ),
    );
  }

  hasClosedPeriodsInYear(scope: TenantScope, year: number): Promise<boolean> {
    return Promise.resolve(
      this.closedYears.has(`${scope.requireCongregationId()}:${year}`),
    );
  }

  createLocalFund(
    scope: TenantScope,
    data: {
      name: string;
      isActive: boolean;
      openingBalance: number | null;
      year: number;
    },
  ): Promise<{ id: number; name: string }> {
    const congId = scope.requireCongregationId();
    const fund: StoredFund = {
      id: this.seq++,
      denominationId: scope.denominationId,
      congregationId: congId,
      name: data.name,
      isActive: data.isActive,
      openingByKey: new Map(),
      balanceByKey: new Map(),
    };
    if (data.openingBalance !== null) {
      fund.openingByKey.set(`${congId}:${data.year}`, data.openingBalance);
      fund.balanceByKey.set(`${congId}`, data.openingBalance);
    }
    this.funds.push(fund);
    return Promise.resolve({ id: fund.id, name: fund.name });
  }

  renameFund(_scope: TenantScope, fundId: number, name: string): Promise<void> {
    const fund = this.funds.find((f) => f.id === fundId);
    if (fund) {
      fund.name = name;
    }
    return Promise.resolve();
  }

  computeFundBalance(scope: TenantScope, fundId: number): Promise<number> {
    const fund = this.funds.find((f) => f.id === fundId);
    const congId = scope.requireCongregationId();
    return Promise.resolve(fund?.balanceByKey.get(`${congId}`) ?? 0);
  }

  createDirective(
    scope: TenantScope,
    data: {
      kind: DirectiveKindValue;
      name: string;
      description: string | null;
      fundId: number | null;
      isActive: boolean;
    },
  ): Promise<DirectiveRecord> {
    const row: StoredDirective = {
      id: this.seq++,
      denominationId: scope.denominationId,
      congregationId: scope.requireCongregationId(),
      ...data,
    };
    this.directives.push(row);
    return Promise.resolve({ ...row, fundCongregationId: null });
  }

  updateDirective(
    _scope: TenantScope,
    id: number,
    data: {
      kind: DirectiveKindValue;
      name: string;
      description: string | null;
      fundId: number | null;
      isActive: boolean;
    },
  ): Promise<DirectiveRecord> {
    const row = this.directives.find((d) => d.id === id)!;
    Object.assign(row, data);
    return Promise.resolve({ ...row, fundCongregationId: null });
  }

  findTerm(
    _scope: TenantScope,
    directiveId: number,
    termId: number,
  ): Promise<DirectiveTermRecord | null> {
    const term = this.terms.find(
      (t) => t.id === termId && t.directiveId === directiveId,
    );
    return Promise.resolve(term ?? null);
  }

  findActiveTerm(
    _scope: TenantScope,
    directiveId: number,
  ): Promise<DirectiveTermRecord | null> {
    const term = this.terms.find(
      (t) => t.directiveId === directiveId && t.status === 'ACTIVE',
    );
    return Promise.resolve(term ?? null);
  }

  createActiveTerm(
    scope: TenantScope,
    directiveId: number,
    data: {
      label: string;
      startedOn: string;
      electionDate: string | null;
      actaReference: string | null;
      notes: string | null;
    },
  ): Promise<DirectiveTermView> {
    const row: StoredTerm = {
      id: this.seq++,
      denominationId: scope.denominationId,
      congregationId: scope.requireCongregationId(),
      directiveId,
      label: data.label,
      startedOn: data.startedOn,
      endedOn: null,
      status: 'ACTIVE',
      electionDate: data.electionDate,
      actaReference: data.actaReference,
      notes: data.notes,
    };
    this.terms.push(row);
    return Promise.resolve({ ...row, members: [] });
  }

  closeTerm(
    _scope: TenantScope,
    termId: number,
    endedOn: string,
  ): Promise<void> {
    const term = this.terms.find((t) => t.id === termId);
    if (term) {
      term.status = 'CLOSED';
      term.endedOn = endedOn;
    }
    return Promise.resolve();
  }

  findMemberAssignment(
    _scope: TenantScope,
    directiveId: number,
    assignmentId: number,
  ): Promise<DirectiveMemberRecord | null> {
    const a = this.assignments.find((item) => item.id === assignmentId);
    if (!a) {
      return Promise.resolve(null);
    }
    const term = this.terms.find((t) => t.id === a.directiveTermId);
    if (!term || term.directiveId !== directiveId) {
      return Promise.resolve(null);
    }
    return Promise.resolve({ ...a, directiveId });
  }

  listActiveAssignments(
    _scope: TenantScope,
    termId: number,
  ): Promise<DirectiveMemberRecord[]> {
    return Promise.resolve(
      this.assignments
        .filter(
          (a) =>
            a.directiveTermId === termId &&
            (a.status === 'ACTIVE' || a.status === 'INTERIM'),
        )
        .map((a) => ({ ...a, directiveId: 0 })),
    );
  }

  createMemberAssignment(
    scope: TenantScope,
    data: {
      directiveTermId: number;
      memberId: number;
      roleId: number;
      startedOn: string;
      status: 'ACTIVE' | 'INTERIM';
      changeReason: string | null;
      replacesMemberId: number | null;
    },
  ): Promise<DirectiveMemberView> {
    const row: StoredMemberAssignment = {
      id: this.seq++,
      denominationId: scope.denominationId,
      congregationId: scope.requireCongregationId(),
      directiveTermId: data.directiveTermId,
      memberId: data.memberId,
      roleId: data.roleId,
      startedOn: data.startedOn,
      endedOn: null,
      status: data.status,
      changeReason: data.changeReason,
      replacesMemberId: data.replacesMemberId,
    };
    this.assignments.push(row);
    return Promise.resolve(this.toMemberView(row));
  }

  closeMemberAssignment(
    _scope: TenantScope,
    assignmentId: number,
    data: {
      status: DirectiveMemberStatusValue;
      endedOn: string;
      changeReason: string | null;
    },
  ): Promise<void> {
    const row = this.assignments.find((a) => a.id === assignmentId);
    if (row) {
      row.status = data.status;
      row.endedOn = data.endedOn;
      row.changeReason = data.changeReason;
    }
    return Promise.resolve();
  }

  listHandovers(
    _scope: TenantScope,
    directiveId: number,
  ): Promise<DirectiveHandoverView[]> {
    return Promise.resolve(
      this.handovers
        .filter((h) => h.directiveId === directiveId)
        .map((h) => this.toHandoverView(h)),
    );
  }

  findHandover(
    _scope: TenantScope,
    directiveId: number,
    handoverId: number,
  ): Promise<DirectiveHandoverView | null> {
    const h = this.handovers.find(
      (item) => item.id === handoverId && item.directiveId === directiveId,
    );
    return Promise.resolve(h ? this.toHandoverView(h) : null);
  }

  createHandover(
    scope: TenantScope,
    directiveId: number,
    data: CreateDirectiveHandoverInput & { deliveredBalance: number },
  ): Promise<DirectiveHandoverView> {
    const row: StoredHandover = {
      id: this.seq++,
      denominationId: scope.denominationId,
      congregationId: scope.requireCongregationId(),
      directiveId,
      outgoingTermId: data.outgoingTermId,
      incomingTermId: data.incomingTermId,
      handoverDate: data.handoverDate,
      deliveredBalance: data.deliveredBalance,
      status: 'DRAFT',
      outgoingLeaderName: data.outgoingLeaderName,
      incomingLeaderName: data.incomingLeaderName,
      witnessName: data.witnessName,
      observations: data.observations,
      signedAt: null,
    };
    this.handovers.push(row);
    return Promise.resolve(this.toHandoverView(row));
  }

  signHandover(
    _scope: TenantScope,
    handoverId: number,
    signedAt: Date,
  ): Promise<DirectiveHandoverView> {
    const h = this.handovers.find((item) => item.id === handoverId)!;
    h.status = 'SIGNED';
    h.signedAt = signedAt.toISOString();
    return Promise.resolve(this.toHandoverView(h));
  }

  private toMemberView(row: StoredMemberAssignment): DirectiveMemberView {
    const member = this.members.find((m) => m.id === row.memberId)!;
    const role = this.roles.find((r) => r.id === row.roleId)!;
    const replaced = row.replacesMemberId
      ? this.assignments.find((a) => a.id === row.replacesMemberId)
      : null;
    const replacedMember = replaced
      ? this.members.find((m) => m.id === replaced.memberId)
      : null;
    return {
      id: row.id,
      directiveTermId: row.directiveTermId,
      memberId: row.memberId,
      memberCode: member.memberCode,
      memberName: member.fullName,
      maskedDocument: member.maskedDocument,
      roleId: row.roleId,
      roleCode: role.code,
      roleName: role.name,
      isExclusiveRole: role.isExclusive,
      startedOn: row.startedOn,
      endedOn: row.endedOn,
      status: row.status,
      changeReason: row.changeReason,
      replacesMemberId: row.replacesMemberId,
      replacesMemberName: replacedMember?.fullName ?? null,
    };
  }

  private toHandoverView(row: StoredHandover): DirectiveHandoverView {
    const outgoing = row.outgoingTermId
      ? this.terms.find((t) => t.id === row.outgoingTermId)
      : null;
    const incoming = this.terms.find((t) => t.id === row.incomingTermId)!;
    return {
      id: row.id,
      directiveId: row.directiveId,
      outgoingTermId: row.outgoingTermId,
      outgoingTermLabel: outgoing?.label ?? null,
      incomingTermId: row.incomingTermId,
      incomingTermLabel: incoming.label,
      handoverDate: row.handoverDate,
      deliveredBalance: row.deliveredBalance,
      status: row.status,
      outgoingLeaderName: row.outgoingLeaderName,
      incomingLeaderName: row.incomingLeaderName,
      witnessName: row.witnessName,
      observations: row.observations,
      signedAt: row.signedAt,
    };
  }
}

function setup() {
  const repo = new InMemoryGovernanceRepository();
  const transactions = new FakeTransactionRunner();
  const audit = new FakeAuditRecorder();
  const clock = FixedClock.at('2026-11-29');
  const roles = new DirectiveRolesService(repo, transactions, audit);
  const directives = new DirectivesService(repo, transactions, audit, clock);
  const lifecycle = new DirectiveLifecycleService(
    repo,
    transactions,
    audit,
    clock,
  );
  return {
    repo,
    roles,
    directives,
    lifecycle,
    actor: contextFor(TENANT_A, ['directives.read', 'directives.manage']),
    sibling: contextFor(TENANT_A_SIBLING, ['directives.read', 'directives.manage']),
    otherDenom: contextFor(TENANT_B, ['directives.read', 'directives.manage']),
  };
}

async function errorCode(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
    return undefined;
  } catch (error) {
    return (error as { response?: { code?: string } }).response?.code;
  }
}

describe('GovernanceModule use cases', () => {
  it('creates a directive with an automatic local fund, opening balance and active term, isolated from sibling sedes', async () => {
    const { directives, actor, sibling } = setup();

    const created = await directives.create(actor, {
      kind: 'COMMITTEE',
      name: 'Comité de Caballeros',
      description: 'Directiva local de caballeros',
      isActive: true,
      fundMode: 'CREATE_LOCAL',
      fundId: null,
      fundName: null,
      openingBalance: 450_000,
      termLabel: 'Vigencia 2026',
      termStartedOn: '2026-01-15',
      electionDate: '2026-01-10',
      actaReference: 'ACT-01',
    });

    expect(created.fundId).toBeTruthy();
    expect(created.fundName).toBe('Comité de Caballeros');
    expect(created.fundIsLocal).toBe(true);
    expect(created.fundCurrentBalance).toBe(450_000);
    expect(created.activeTermLabel).toBe('Vigencia 2026');
    expect(await directives.list(sibling)).toEqual([]);
    await expect(directives.getDetail(sibling, created.id)).rejects.toThrow();
  });

  it('locks opening balance creation on new directive local funds when closed periods exist in the year', async () => {
    const { repo, directives, actor } = setup();
    repo.closedYears.add('10:2026');

    expect(
      await errorCode(
        directives.create(actor, {
          kind: 'COMMITTEE',
          name: 'Damas Dorcas',
          description: null,
          isActive: true,
          fundMode: 'CREATE_LOCAL',
          fundId: null,
          fundName: null,
          openingBalance: 120_000,
          termLabel: null,
          termStartedOn: null,
          electionDate: null,
          actaReference: null,
        }),
      ),
    ).toBe('OPENING_BALANCE_LOCKED');
  });

  it('enforces exclusive roles, allows atomic member replacement and supports annual handover renewal', async () => {
    const { repo, roles, directives, lifecycle, actor } = setup();
    const roleList = await roles.list(actor);
    const presidentRole = roleList.find((r) => r.code === 'PRESIDENT')!;
    const vocalRole = roleList.find((r) => r.code === 'VOCAL')!;

    const created = await directives.create(actor, {
      kind: 'LOCAL_BOARD',
      name: 'Junta Local',
      description: null,
      isActive: true,
      fundMode: 'CREATE_LOCAL',
      fundId: null,
      fundName: 'Fondo Junta Local',
      openingBalance: 300_000,
      termLabel: 'Vigencia 2026',
      termStartedOn: '2026-01-01',
      electionDate: null,
      actaReference: null,
    });

    const firstPresident = await lifecycle.assignMember(
      actor,
      created.id,
      created.activeTermId!,
      {
        memberId: 101,
        roleId: presidentRole.id,
        startedOn: '2026-01-01',
        status: 'ACTIVE',
        changeReason: 'Elección asamblea',
      },
    );

    expect(
      await errorCode(
        lifecycle.assignMember(actor, created.id, created.activeTermId!, {
          memberId: 102,
          roleId: presidentRole.id,
          startedOn: '2026-02-01',
          status: 'ACTIVE',
          changeReason: null,
        }),
      ),
    ).toBe('EXCLUSIVE_ROLE_OCCUPIED');

    // Multiple non-exclusive Vocales are allowed in the same term
    await lifecycle.assignMember(actor, created.id, created.activeTermId!, {
      memberId: 102,
      roleId: vocalRole.id,
      startedOn: '2026-01-01',
      status: 'ACTIVE',
      changeReason: null,
    });
    await lifecycle.assignMember(actor, created.id, created.activeTermId!, {
      memberId: 103,
      roleId: vocalRole.id,
      startedOn: '2026-01-01',
      status: 'ACTIVE',
      changeReason: null,
    });

    const replacement = await lifecycle.replaceMember(
      actor,
      created.id,
      firstPresident.id,
      {
        incomingMemberId: 103,
        endedOn: '2026-07-01',
        startedOn: '2026-07-01',
        outgoingStatus: 'RESIGNED',
        incomingStatus: 'ACTIVE',
        changeReason: 'Traslado laboral del titular',
      },
    );
    expect(replacement.replacesMemberId).toBe(firstPresident.id);
    expect(replacement.replacesMemberName).toBe('Carlos Alberto Pérez');

    // Simulate updated fund balance before handover
    repo.funds[0].balanceByKey.set('10', 825_500);
    const nextTerm = await lifecycle.renewTerm(actor, created.id, {
      label: 'Vigencia 2027',
      startedOn: '2027-01-01',
      previousEndedOn: '2026-12-31',
      electionDate: '2026-12-20',
      actaReference: 'ACT-2027-01',
      notes: 'Cambio anual',
      members: [
        {
          memberId: 102,
          roleId: presidentRole.id,
          startedOn: '2027-01-01',
          status: 'ACTIVE',
          changeReason: 'Elegida en asamblea',
        },
      ],
      createHandover: true,
      outgoingLeaderName: 'Andrés Felipe Ruiz',
      incomingLeaderName: 'María Fernanda Gómez',
      witnessName: 'Pastor titular',
      observations: 'Entrega sin novedades',
    });

    expect(nextTerm.members).toHaveLength(1);
    const detail = await directives.getDetail(actor, created.id);
    expect(detail.handovers).toHaveLength(1);
    expect(detail.handovers[0].deliveredBalance).toBe(825_500);
    expect(detail.handovers[0].status).toBe('DRAFT');

    const signed = await lifecycle.signHandover(
      actor,
      created.id,
      detail.handovers[0].id,
    );
    expect(signed.status).toBe('SIGNED');
    expect(signed.signedAt).not.toBeNull();
  });

  it('creates custom directive roles cleanly', async () => {
    const { roles, actor } = setup();
    const created = await roles.create(actor, {
      code: null,
      name: 'Subtesorero(a)',
      isExclusive: false,
    });
    expect(created.code).toBe('SUBTESORERO_A');
    expect(created.isExclusive).toBe(false);
  });
});
