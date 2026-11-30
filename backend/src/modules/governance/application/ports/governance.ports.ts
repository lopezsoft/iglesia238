import type { Transaction } from '../../../../common/persistence/transaction.js';
import type { TenantScope } from '../../../../common/tenancy/tenant-scope.js';
import type { TemplateDirectiveRole } from '../../../denominations/application/denomination-template.js';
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
} from '../governance.models.js';

export const GOVERNANCE_REPOSITORY = Symbol('GOVERNANCE_REPOSITORY');

export interface DirectiveRecord {
  readonly id: number;
  readonly denominationId: number;
  readonly congregationId: number;
  readonly kind: DirectiveKindValue;
  readonly name: string;
  readonly description: string | null;
  readonly fundId: number | null;
  readonly fundCongregationId: number | null;
  readonly isActive: boolean;
}

export interface DirectiveTermRecord {
  readonly id: number;
  readonly denominationId: number;
  readonly congregationId: number;
  readonly directiveId: number;
  readonly label: string;
  readonly startedOn: string;
  readonly endedOn: string | null;
  readonly status: DirectiveTermStatusValue;
}

export interface DirectiveMemberRecord {
  readonly id: number;
  readonly directiveTermId: number;
  readonly directiveId: number;
  readonly memberId: number;
  readonly roleId: number;
  readonly startedOn: string;
  readonly endedOn: string | null;
  readonly status: DirectiveMemberStatusValue;
}

export interface ActiveMemberInfo {
  readonly memberId: number;
  readonly fullName: string;
}

export interface FundInfo {
  readonly id: number;
  readonly name: string;
  readonly congregationId: number | null;
  readonly linkedDirectiveId: number | null;
}

export interface GovernanceRepository {
  ensureDefaultRoles(
    denominationId: number,
    defaults: readonly TemplateDirectiveRole[],
  ): Promise<void>;
  listRoles(scope: TenantScope): Promise<DirectiveRoleView[]>;
  findRole(
    scope: TenantScope,
    id: number,
    transaction?: Transaction,
  ): Promise<DirectiveRoleView | null>;
  createRole(
    scope: TenantScope,
    data: {
      code: string;
      name: string;
      isExclusive: boolean;
      displayOrder: number;
    },
    transaction: Transaction,
  ): Promise<DirectiveRoleView>;

  searchMemberCandidates(
    scope: TenantScope,
    query: string,
    limit: number,
  ): Promise<DirectiveMemberCandidateView[]>;
  findActiveMember(
    scope: TenantScope,
    memberId: number,
    transaction: Transaction,
  ): Promise<ActiveMemberInfo | null>;

  listDirectives(
    scope: TenantScope,
    asOfDate: string,
  ): Promise<DirectiveSummaryView[]>;
  findDirective(
    scope: TenantScope,
    id: number,
    transaction?: Transaction,
  ): Promise<DirectiveRecord | null>;
  findDirectiveByName(
    scope: TenantScope,
    name: string,
    excludeId: number | null,
    transaction: Transaction,
  ): Promise<DirectiveRecord | null>;
  getDirectiveDetail(
    scope: TenantScope,
    id: number,
    asOfDate: string,
  ): Promise<DirectiveDetailView | null>;

  findVisibleFund(
    scope: TenantScope,
    fundId: number,
    transaction: Transaction,
  ): Promise<FundInfo | null>;
  hasVisibleFundName(
    scope: TenantScope,
    name: string,
    excludeFundId: number | null,
    transaction: Transaction,
  ): Promise<boolean>;
  hasClosedPeriodsInYear(
    scope: TenantScope,
    year: number,
    transaction: Transaction,
  ): Promise<boolean>;
  createLocalFund(
    scope: TenantScope,
    data: {
      name: string;
      isActive: boolean;
      openingBalance: number | null;
      year: number;
      createdById: number;
    },
    transaction: Transaction,
  ): Promise<{ id: number; name: string }>;
  renameFund(
    scope: TenantScope,
    fundId: number,
    name: string,
    transaction: Transaction,
  ): Promise<void>;
  computeFundBalance(
    scope: TenantScope,
    fundId: number,
    asOfDate: string,
    transaction?: Transaction,
  ): Promise<number>;

  createDirective(
    scope: TenantScope,
    data: {
      kind: DirectiveKindValue;
      name: string;
      description: string | null;
      fundId: number | null;
      isActive: boolean;
    },
    transaction: Transaction,
  ): Promise<DirectiveRecord>;
  updateDirective(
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
  ): Promise<DirectiveRecord>;

  findTerm(
    scope: TenantScope,
    directiveId: number,
    termId: number,
    transaction?: Transaction,
  ): Promise<DirectiveTermRecord | null>;
  findActiveTerm(
    scope: TenantScope,
    directiveId: number,
    transaction: Transaction,
  ): Promise<DirectiveTermRecord | null>;
  createActiveTerm(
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
  ): Promise<DirectiveTermView>;
  closeTerm(
    scope: TenantScope,
    termId: number,
    endedOn: string,
    closedById: number,
    transaction: Transaction,
  ): Promise<void>;

  findMemberAssignment(
    scope: TenantScope,
    directiveId: number,
    assignmentId: number,
    transaction: Transaction,
  ): Promise<DirectiveMemberRecord | null>;
  listActiveAssignments(
    scope: TenantScope,
    termId: number,
    transaction: Transaction,
  ): Promise<DirectiveMemberRecord[]>;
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
      exclusiveRoleKey: number | null;
      createdById: number;
    },
    transaction: Transaction,
  ): Promise<DirectiveMemberView>;
  closeMemberAssignment(
    scope: TenantScope,
    assignmentId: number,
    data: {
      status: DirectiveMemberStatusValue;
      endedOn: string;
      changeReason: string | null;
      closedById: number;
    },
    transaction: Transaction,
  ): Promise<void>;

  listHandovers(
    scope: TenantScope,
    directiveId: number,
  ): Promise<DirectiveHandoverView[]>;
  findHandover(
    scope: TenantScope,
    directiveId: number,
    handoverId: number,
    transaction: Transaction,
  ): Promise<DirectiveHandoverView | null>;
  createHandover(
    scope: TenantScope,
    directiveId: number,
    data: CreateDirectiveHandoverInput & {
      deliveredBalance: number;
      createdById: number;
    },
    transaction: Transaction,
  ): Promise<DirectiveHandoverView>;
  signHandover(
    scope: TenantScope,
    handoverId: number,
    signedAt: Date,
    transaction: Transaction,
  ): Promise<DirectiveHandoverView>;
}
