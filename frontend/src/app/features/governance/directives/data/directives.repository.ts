import { Observable } from 'rxjs';
import {
  AssignDirectiveMemberCommand,
  CloseDirectiveMemberCommand,
  CreateDirectiveCommand,
  CreateDirectiveHandoverCommand,
  DirectiveDetail,
  DirectiveFundOption,
  DirectiveHandoverRow,
  DirectiveMemberCandidate,
  DirectiveMemberRow,
  DirectiveRoleItem,
  DirectiveSummary,
  DirectiveTermRow,
  RenewDirectiveTermCommand,
  ReplaceDirectiveMemberCommand,
  UpdateDirectiveCommand,
} from './directives.models';

export abstract class DirectivesRepository {
  abstract listRoles(): Observable<DirectiveRoleItem[]>;
  abstract createRole(input: { code?: string | null; name: string; isExclusive: boolean }): Observable<DirectiveRoleItem>;
  abstract searchMemberCandidates(query: string, limit?: number): Observable<DirectiveMemberCandidate[]>;

  abstract listDirectives(): Observable<DirectiveSummary[]>;
  abstract getDirective(id: number): Observable<DirectiveDetail>;
  abstract createDirective(command: CreateDirectiveCommand): Observable<DirectiveDetail>;
  abstract updateDirective(id: number, command: UpdateDirectiveCommand): Observable<DirectiveDetail>;

  abstract renewTerm(directiveId: number, command: RenewDirectiveTermCommand): Observable<DirectiveTermRow>;
  abstract assignMember(
    directiveId: number,
    termId: number,
    command: AssignDirectiveMemberCommand,
  ): Observable<DirectiveMemberRow>;
  abstract replaceMember(
    directiveId: number,
    assignmentId: number,
    command: ReplaceDirectiveMemberCommand,
  ): Observable<DirectiveMemberRow>;
  abstract closeMember(directiveId: number, assignmentId: number, command: CloseDirectiveMemberCommand): Observable<void>;

  abstract listAvailableFunds(): Observable<DirectiveFundOption[]>;
  abstract createHandover(
    directiveId: number,
    command: CreateDirectiveHandoverCommand,
  ): Observable<DirectiveHandoverRow>;
  abstract signHandover(directiveId: number, handoverId: number): Observable<DirectiveHandoverRow>;
}
