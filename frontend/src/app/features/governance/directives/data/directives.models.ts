export type DirectiveKind = 'LOCAL_BOARD' | 'COMMITTEE' | 'MINISTRY';
export type DirectiveTermStatus = 'PLANNED' | 'ACTIVE' | 'CLOSED';
export type DirectiveMemberStatus = 'ACTIVE' | 'INTERIM' | 'REPLACED' | 'RESIGNED' | 'REMOVED' | 'TERM_ENDED';
export type HandoverStatus = 'DRAFT' | 'SIGNED';
export type DirectiveFundMode = 'CREATE_LOCAL' | 'LINK_EXISTING' | 'NONE';

export const DIRECTIVE_KIND_LABELS: Readonly<Record<DirectiveKind, string>> = {
  LOCAL_BOARD: 'Junta Local',
  COMMITTEE: 'Comité',
  MINISTRY: 'Ministerio',
};

export const DIRECTIVE_MEMBER_STATUS_LABELS: Readonly<Record<DirectiveMemberStatus, string>> = {
  ACTIVE: 'Vigente',
  INTERIM: 'Encargado / Interino',
  REPLACED: 'Reemplazado',
  RESIGNED: 'Renuncia',
  REMOVED: 'Retirado',
  TERM_ENDED: 'Fin de vigencia',
};

export interface DirectiveRoleItem {
  readonly id: number;
  readonly denominationId: number;
  readonly code: string;
  readonly name: string;
  readonly isExclusive: boolean;
  readonly displayOrder: number;
  readonly isActive: boolean;
}

export interface DirectiveMemberCandidate {
  readonly memberId: number;
  readonly personId: number;
  readonly memberCode: string | null;
  readonly fullName: string;
  readonly maskedDocument: string | null;
}

export interface DirectiveMemberRow {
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
  readonly status: DirectiveMemberStatus;
  readonly changeReason: string | null;
  readonly replacesMemberId: number | null;
  readonly replacesMemberName: string | null;
}

export interface DirectiveTermRow {
  readonly id: number;
  readonly directiveId: number;
  readonly label: string;
  readonly startedOn: string;
  readonly endedOn: string | null;
  readonly status: DirectiveTermStatus;
  readonly electionDate: string | null;
  readonly actaReference: string | null;
  readonly notes: string | null;
  readonly members: readonly DirectiveMemberRow[];
}

export interface DirectiveHandoverRow {
  readonly id: number;
  readonly directiveId: number;
  readonly outgoingTermId: number | null;
  readonly outgoingTermLabel: string | null;
  readonly incomingTermId: number;
  readonly incomingTermLabel: string;
  readonly handoverDate: string;
  readonly deliveredBalance: number;
  readonly status: HandoverStatus;
  readonly outgoingLeaderName: string | null;
  readonly incomingLeaderName: string | null;
  readonly witnessName: string | null;
  readonly observations: string | null;
  readonly signedAt: string | null;
}

export interface DirectiveSummary {
  readonly id: number;
  readonly denominationId: number;
  readonly congregationId: number;
  readonly congregationName: string;
  readonly kind: DirectiveKind;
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

export interface DirectiveDetail extends DirectiveSummary {
  readonly terms: readonly DirectiveTermRow[];
  readonly handovers: readonly DirectiveHandoverRow[];
}

export interface CreateDirectiveCommand {
  readonly kind: DirectiveKind;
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

export interface UpdateDirectiveCommand {
  readonly kind: DirectiveKind;
  readonly name: string;
  readonly description: string | null;
  readonly isActive: boolean;
  readonly fundId: number | null;
  readonly syncFundName: boolean;
}

export interface AssignDirectiveMemberCommand {
  readonly memberId: number;
  readonly roleId: number;
  readonly startedOn: string;
  readonly status: 'ACTIVE' | 'INTERIM';
  readonly changeReason: string | null;
}

export interface ReplaceDirectiveMemberCommand {
  readonly incomingMemberId: number;
  readonly endedOn: string;
  readonly startedOn: string;
  readonly outgoingStatus: 'REPLACED' | 'RESIGNED' | 'REMOVED';
  readonly incomingStatus: 'ACTIVE' | 'INTERIM';
  readonly changeReason: string;
}

export interface CloseDirectiveMemberCommand {
  readonly endedOn: string;
  readonly status: 'RESIGNED' | 'REMOVED' | 'REPLACED';
  readonly changeReason: string;
}

export interface RenewDirectiveTermCommand {
  readonly label: string;
  readonly startedOn: string;
  readonly previousEndedOn: string | null;
  readonly electionDate: string | null;
  readonly actaReference: string | null;
  readonly notes: string | null;
  readonly members: readonly AssignDirectiveMemberCommand[];
  readonly createHandover: boolean;
  readonly outgoingLeaderName: string | null;
  readonly incomingLeaderName: string | null;
  readonly witnessName: string | null;
  readonly observations: string | null;
}

export interface DirectiveFundOption {
  readonly id: number;
  readonly name: string;
  readonly congregationId: number | null;
  readonly isActive: boolean;
  readonly directiveId: number | null;
  readonly directiveName: string | null;
}

export interface CreateDirectiveHandoverCommand {
  readonly outgoingTermId: number | null;
  readonly incomingTermId: number;
  readonly handoverDate: string;
  readonly deliveredBalance: number | null;
  readonly outgoingLeaderName: string | null;
  readonly incomingLeaderName: string | null;
  readonly witnessName: string | null;
  readonly observations: string | null;
}
