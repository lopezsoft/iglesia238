import type { TenantScope } from '../../../../common/tenancy/tenant-scope.js';
import type {
  BudgetLineRef,
  DirectiveRef,
  MemberRef,
} from '../../domain/planning.models.js';

export const GOVERNANCE_LOOKUP = Symbol('PLANNING_GOVERNANCE_LOOKUP');
export const BUDGET_LOOKUP = Symbol('PLANNING_BUDGET_LOOKUP');

/** Puerto ACL hacia Directivas y Miembros de la sede, desacoplado de GovernanceModule. */
export interface GovernanceLookupPort {
  listDirectives(scope: TenantScope): Promise<DirectiveRef[]>;
  findDirective(
    scope: TenantScope,
    directiveId: number,
  ): Promise<DirectiveRef | null>;
  listActiveMembers(scope: TenantScope): Promise<MemberRef[]>;
  findMember(scope: TenantScope, memberId: number): Promise<MemberRef | null>;
  findDirectiveTerm(
    scope: TenantScope,
    directiveId: number,
    termId: number,
  ): Promise<{ id: number } | null>;
}

/** Puerto ACL opcional de solo lectura hacia líneas presupuestales de comités. */
export interface BudgetLookupPort {
  listCommitteeLines(
    scope: TenantScope,
    year: number,
  ): Promise<BudgetLineRef[]>;
  findCommitteeLine(
    scope: TenantScope,
    lineId: number,
  ): Promise<BudgetLineRef | null>;
}
