export type DirectiveKindValue = 'LOCAL_BOARD' | 'COMMITTEE' | 'MINISTRY';
export type DirectiveTermStatusValue = 'PLANNED' | 'ACTIVE' | 'CLOSED';
export type DirectiveMemberStatusValue =
  | 'ACTIVE'
  | 'INTERIM'
  | 'REPLACED'
  | 'RESIGNED'
  | 'REMOVED'
  | 'TERM_ENDED';
export type HandoverStatusValue = 'DRAFT' | 'SIGNED';
export type DirectiveFundMode = 'CREATE_LOCAL' | 'LINK_EXISTING' | 'NONE';

export const DIRECTIVE_KINDS: readonly DirectiveKindValue[] = [
  'LOCAL_BOARD',
  'COMMITTEE',
  'MINISTRY',
];

export const DIRECTIVE_MEMBER_CLOSE_STATUSES: readonly DirectiveMemberStatusValue[] =
  ['REPLACED', 'RESIGNED', 'REMOVED'];

export interface DirectiveRoleView {
  readonly id: number;
  readonly denominationId: number;
  readonly code: string;
  readonly name: string;
  readonly isExclusive: boolean;
  readonly displayOrder: number;
  readonly isActive: boolean;
}

export interface DirectiveMemberCandidateView {
  readonly memberId: number;
  readonly personId: number;
  readonly memberCode: string | null;
  readonly fullName: string;
  readonly maskedDocument: string | null;
}

export interface DirectiveMemberView {
  readonly id: number;
  readonly directiveTermId: number;
  readonly memberId: number;
  readonly memberCode: string | null;
  readonly memberName: string;
  readonly maskedDocument: string | null;
  readonly roleId: number;
  readonly roleCode: string;
  readonly roleName: string;
  readonly isExclusiveRole: boolean;
  readonly startedOn: string;
  readonly endedOn: string | null;
  readonly status: DirectiveMemberStatusValue;
  readonly changeReason: string | null;
  readonly replacesMemberId: number | null;
  readonly replacesMemberName: string | null;
}

export interface DirectiveTermView {
  readonly id: number;
  readonly directiveId: number;
  readonly label: string;
  readonly startedOn: string;
  readonly endedOn: string | null;
  readonly status: DirectiveTermStatusValue;
  readonly electionDate: string | null;
  readonly actaReference: string | null;
  readonly notes: string | null;
  readonly members: readonly DirectiveMemberView[];
}

export interface DirectiveHandoverView {
  readonly id: number;
  readonly directiveId: number;
  readonly outgoingTermId: number | null;
  readonly outgoingTermLabel: string | null;
  readonly incomingTermId: number;
  readonly incomingTermLabel: string;
  readonly handoverDate: string;
  readonly deliveredBalance: number;
  readonly status: HandoverStatusValue;
  readonly outgoingLeaderName: string | null;
  readonly incomingLeaderName: string | null;
  readonly witnessName: string | null;
  readonly observations: string | null;
  readonly signedAt: string | null;
}

export interface DirectiveSummaryView {
  readonly id: number;
  readonly denominationId: number;
  readonly congregationId: number;
  readonly congregationName: string;
  readonly kind: DirectiveKindValue;
  readonly name: string;
  readonly description: string | null;
  readonly fundId: number | null;
  readonly fundName: string | null;
  readonly fundIsLocal: boolean;
  readonly fundCurrentBalance: number | null;
  readonly isActive: boolean;
  readonly activeTermId: number | null;
  readonly activeTermLabel: string | null;
  readonly activeMembersCount: number;
  readonly handoversCount: number;
}

export interface DirectiveDetailView extends DirectiveSummaryView {
  readonly terms: readonly DirectiveTermView[];
  readonly handovers: readonly DirectiveHandoverView[];
}

export interface CreateDirectiveRoleInput {
  readonly code?: string | null;
  readonly name: string;
  readonly isExclusive: boolean;
  readonly displayOrder?: number;
}

export interface CreateDirectiveInput {
  readonly kind: DirectiveKindValue;
  readonly name: string;
  readonly description: string | null;
  readonly isActive: boolean;
  readonly fundMode: DirectiveFundMode;
  readonly fundId: number | null;
  readonly fundName: string | null;
  readonly openingBalance: number | null;
  readonly termLabel: string | null;
  readonly termStartedOn: string | null;
  readonly electionDate: string | null;
  readonly actaReference: string | null;
}

export interface UpdateDirectiveInput {
  readonly kind: DirectiveKindValue;
  readonly name: string;
  readonly description: string | null;
  readonly isActive: boolean;
  readonly fundId: number | null;
  readonly syncFundName: boolean;
}

export interface AssignDirectiveMemberInput {
  readonly memberId: number;
  readonly roleId: number;
  readonly startedOn: string;
  readonly status: 'ACTIVE' | 'INTERIM';
  readonly changeReason: string | null;
}

export interface ReplaceDirectiveMemberInput {
  readonly incomingMemberId: number;
  readonly endedOn: string;
  readonly startedOn: string;
  readonly outgoingStatus: 'REPLACED' | 'RESIGNED' | 'REMOVED';
  readonly incomingStatus: 'ACTIVE' | 'INTERIM';
  readonly changeReason: string;
}

export interface CloseDirectiveMemberInput {
  readonly endedOn: string;
  readonly status: 'RESIGNED' | 'REMOVED' | 'REPLACED';
  readonly changeReason: string;
}

export interface RenewDirectiveTermInput {
  readonly label: string;
  readonly startedOn: string;
  readonly previousEndedOn: string | null;
  readonly electionDate: string | null;
  readonly actaReference: string | null;
  readonly notes: string | null;
  readonly members: readonly AssignDirectiveMemberInput[];
  readonly createHandover: boolean;
  readonly outgoingLeaderName: string | null;
  readonly incomingLeaderName: string | null;
  readonly witnessName: string | null;
  readonly observations: string | null;
}

export interface CreateDirectiveHandoverInput {
  readonly outgoingTermId: number | null;
  readonly incomingTermId: number;
  readonly handoverDate: string;
  readonly deliveredBalance: number | null;
  readonly outgoingLeaderName: string | null;
  readonly incomingLeaderName: string | null;
  readonly witnessName: string | null;
  readonly observations: string | null;
}
