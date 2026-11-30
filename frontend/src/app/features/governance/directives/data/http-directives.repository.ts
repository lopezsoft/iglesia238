import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, of } from 'rxjs';
import { apiUrl } from '../../../../core/http/api-url';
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
import { DirectivesRepository } from './directives.repository';

@Injectable()
export class HttpDirectivesRepository extends DirectivesRepository {
  private readonly http = inject(HttpClient);

  override listRoles(): Observable<DirectiveRoleItem[]> {
    return this.http.get<DirectiveRoleItem[]>(apiUrl('/governance/directive-roles'));
  }

  override createRole(input: { code?: string | null; name: string; isExclusive: boolean }): Observable<DirectiveRoleItem> {
    return this.http.post<DirectiveRoleItem>(apiUrl('/governance/directive-roles'), input);
  }

  override searchMemberCandidates(query: string, limit = 10): Observable<DirectiveMemberCandidate[]> {
    const params = new HttpParams().set('q', query).set('limit', String(limit));
    return this.http.get<DirectiveMemberCandidate[]>(apiUrl('/governance/member-candidates'), { params });
  }

  override listDirectives(): Observable<DirectiveSummary[]> {
    return this.http.get<DirectiveSummary[]>(apiUrl('/governance/directives'));
  }

  override getDirective(id: number): Observable<DirectiveDetail> {
    return this.http.get<DirectiveDetail>(apiUrl(`/governance/directives/${id}`));
  }

  override createDirective(command: CreateDirectiveCommand): Observable<DirectiveDetail> {
    return this.http.post<DirectiveDetail>(apiUrl('/governance/directives'), command);
  }

  override updateDirective(id: number, command: UpdateDirectiveCommand): Observable<DirectiveDetail> {
    return this.http.put<DirectiveDetail>(apiUrl(`/governance/directives/${id}`), command);
  }

  override renewTerm(directiveId: number, command: RenewDirectiveTermCommand): Observable<DirectiveTermRow> {
    return this.http.post<DirectiveTermRow>(apiUrl(`/governance/directives/${directiveId}/terms/renew`), command);
  }

  override assignMember(
    directiveId: number,
    termId: number,
    command: AssignDirectiveMemberCommand,
  ): Observable<DirectiveMemberRow> {
    return this.http.post<DirectiveMemberRow>(
      apiUrl(`/governance/directives/${directiveId}/terms/${termId}/members`),
      command,
    );
  }

  override replaceMember(
    directiveId: number,
    assignmentId: number,
    command: ReplaceDirectiveMemberCommand,
  ): Observable<DirectiveMemberRow> {
    return this.http.post<DirectiveMemberRow>(
      apiUrl(`/governance/directives/${directiveId}/members/${assignmentId}/replace`),
      command,
    );
  }

  override closeMember(
    directiveId: number,
    assignmentId: number,
    command: CloseDirectiveMemberCommand,
  ): Observable<void> {
    return this.http.post<void>(apiUrl(`/governance/directives/${directiveId}/members/${assignmentId}/close`), command);
  }

  override listAvailableFunds(): Observable<DirectiveFundOption[]> {
    return this.http.get<DirectiveFundOption[]>(apiUrl('/accounting/funds')).pipe(catchError(() => of([])));
  }

  override createHandover(
    directiveId: number,
    command: CreateDirectiveHandoverCommand,
  ): Observable<DirectiveHandoverRow> {
    return this.http.post<DirectiveHandoverRow>(apiUrl(`/governance/directives/${directiveId}/handovers`), command);
  }

  override signHandover(directiveId: number, handoverId: number): Observable<DirectiveHandoverRow> {
    return this.http.patch<DirectiveHandoverRow>(
      apiUrl(`/governance/directives/${directiveId}/handovers/${handoverId}/sign`),
      {},
    );
  }
}
