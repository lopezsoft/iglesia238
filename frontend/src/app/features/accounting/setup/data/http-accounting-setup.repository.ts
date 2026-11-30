import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, of } from 'rxjs';
import { apiUrl } from '../../../../core/http/api-url';
import {
  AccountRow,
  ApplyStandardCatalogResult,
  ContributionTypeRow,
  CreateInternalTransferCommand,
  CreateTreasuryHandoverCommand,
  DirectiveOption,
  FundRow,
  InternalTransferRow,
  OpenPeriodCommand,
  OpeningBalancesMatrix,
  PeriodRow,
  SaveAccountCommand,
  SaveContributionTypeCommand,
  SaveFundCommand,
  SaveOpeningBalancesCommand,
  SaveTitheRuleCommand,
  SaveTreasuryAccountCommand,
  SaveTreasuryProfileCommand,
  SetupOverview,
  TitheRuleRow,
  TreasuryAccountRow,
  TreasuryHandoverRow,
  TreasuryProfileView,
} from './accounting-setup.models';
import { AccountingSetupRepository } from './accounting-setup.repository';

/** Adapter of the accounting setup over `/api/accounting/*`. */
@Injectable()
export class HttpAccountingSetupRepository extends AccountingSetupRepository {
  private readonly http = inject(HttpClient);

  override overview(): Observable<SetupOverview> {
    return this.http.get<SetupOverview>(apiUrl('/accounting/setup/overview'));
  }

  // --- Funds ---------------------------------------------------------------------------------------

  override listFunds(): Observable<FundRow[]> {
    return this.http.get<FundRow[]>(apiUrl('/accounting/funds'));
  }

  override saveFund(command: SaveFundCommand): Observable<FundRow> {
    const { id, ...body } = command;
    return id === null
      ? this.http.post<FundRow>(apiUrl('/accounting/funds'), body)
      : this.http.put<FundRow>(apiUrl(`/accounting/funds/${id}`), body);
  }

  override deleteFund(id: number): Observable<void> {
    return this.http.delete<void>(apiUrl(`/accounting/funds/${id}`));
  }

  // --- Chart of accounts ---------------------------------------------------------------------------

  override listAccounts(): Observable<AccountRow[]> {
    return this.http.get<AccountRow[]>(apiUrl('/accounting/accounts'));
  }

  override saveAccount(command: SaveAccountCommand): Observable<AccountRow> {
    if (command.id === null) {
      const { id: _id, ...body } = command;
      return this.http.post<AccountRow>(apiUrl('/accounting/accounts'), body);
    }
    // The parent and the nature are fixed once the account exists.
    const { code, legacyCode, name, isPostable, defaultFundId } = command;
    return this.http.put<AccountRow>(apiUrl(`/accounting/accounts/${command.id}`), {
      code,
      ...(legacyCode !== undefined ? { legacyCode } : {}),
      name,
      isPostable,
      defaultFundId,
    });
  }

  override setAccountActive(id: number, isActive: boolean): Observable<AccountRow> {
    return this.http.patch<AccountRow>(apiUrl(`/accounting/accounts/${id}/active`), { isActive });
  }

  override deleteAccount(id: number): Observable<void> {
    return this.http.delete<void>(apiUrl(`/accounting/accounts/${id}`));
  }

  // --- Contribution types --------------------------------------------------------------------------

  override listContributionTypes(): Observable<ContributionTypeRow[]> {
    return this.http.get<ContributionTypeRow[]>(apiUrl('/accounting/contribution-types'));
  }

  override saveContributionType(command: SaveContributionTypeCommand): Observable<ContributionTypeRow> {
    const { id, ...body } = command;
    return id === null
      ? this.http.post<ContributionTypeRow>(apiUrl('/accounting/contribution-types'), body)
      : this.http.put<ContributionTypeRow>(apiUrl(`/accounting/contribution-types/${id}`), body);
  }

  override setContributionTypeActive(id: number, isActive: boolean): Observable<ContributionTypeRow> {
    return this.http.patch<ContributionTypeRow>(apiUrl(`/accounting/contribution-types/${id}/active`), { isActive });
  }

  // --- Periods -------------------------------------------------------------------------------------

  override listPeriods(): Observable<PeriodRow[]> {
    return this.http.get<PeriodRow[]>(apiUrl('/accounting/periods'));
  }

  override openPeriod(command: OpenPeriodCommand): Observable<PeriodRow> {
    return this.http.post<PeriodRow>(apiUrl('/accounting/periods'), command);
  }

  // --- Tithe percentages ---------------------------------------------------------------------------

  override listTitheRules(): Observable<TitheRuleRow[]> {
    return this.http.get<TitheRuleRow[]>(apiUrl('/accounting/tithe-rules'));
  }

  override saveTitheRule(command: SaveTitheRuleCommand): Observable<TitheRuleRow> {
    const { id, ...body } = command;
    return id === null
      ? this.http.post<TitheRuleRow>(apiUrl('/accounting/tithe-rules'), body)
      : this.http.put<TitheRuleRow>(apiUrl(`/accounting/tithe-rules/${id}`), body);
  }

  override deleteTitheRule(id: number): Observable<void> {
    return this.http.delete<void>(apiUrl(`/accounting/tithe-rules/${id}`));
  }

  // --- Treasury custody accounts -------------------------------------------------------------------

  override listTreasuryAccounts(): Observable<TreasuryAccountRow[]> {
    return this.http.get<TreasuryAccountRow[]>(apiUrl('/accounting/treasury-accounts'));
  }

  override saveTreasuryAccount(command: SaveTreasuryAccountCommand): Observable<TreasuryAccountRow> {
    const { id, ...body } = command;
    return id === null
      ? this.http.post<TreasuryAccountRow>(apiUrl('/accounting/treasury-accounts'), body)
      : this.http.put<TreasuryAccountRow>(apiUrl(`/accounting/treasury-accounts/${id}`), body);
  }

  override deleteTreasuryAccount(id: number): Observable<void> {
    return this.http.delete<void>(apiUrl(`/accounting/treasury-accounts/${id}`));
  }

  // --- Opening balances reconciliation -------------------------------------------------------------

  override getOpeningMatrix(year: number): Observable<OpeningBalancesMatrix> {
    const params = new HttpParams().set('year', String(year));
    return this.http.get<OpeningBalancesMatrix>(apiUrl('/accounting/opening-balances'), { params });
  }

  override saveOpeningMatrix(command: SaveOpeningBalancesCommand): Observable<OpeningBalancesMatrix> {
    return this.http.put<OpeningBalancesMatrix>(apiUrl('/accounting/opening-balances'), command);
  }

  // --- Treasury handovers --------------------------------------------------------------------------

  override listTreasuryHandovers(year: number): Observable<TreasuryHandoverRow[]> {
    const params = new HttpParams().set('year', String(year));
    return this.http.get<TreasuryHandoverRow[]>(apiUrl('/accounting/treasury-handovers'), { params });
  }

  override createTreasuryHandover(command: CreateTreasuryHandoverCommand): Observable<TreasuryHandoverRow> {
    return this.http.post<TreasuryHandoverRow>(apiUrl('/accounting/treasury-handovers'), command);
  }

  override signTreasuryHandover(id: number): Observable<TreasuryHandoverRow> {
    return this.http.patch<TreasuryHandoverRow>(apiUrl(`/accounting/treasury-handovers/${id}/sign`), {});
  }

  // --- Internal transfers (TR) ---------------------------------------------------------------------

  override listInternalTransfers(year: number): Observable<InternalTransferRow[]> {
    const params = new HttpParams().set('year', String(year));
    return this.http.get<InternalTransferRow[]>(apiUrl('/accounting/internal-transfers'), { params });
  }

  override createInternalTransfer(command: CreateInternalTransferCommand): Observable<InternalTransferRow> {
    return this.http.post<InternalTransferRow>(apiUrl('/accounting/internal-transfers'), command);
  }

  override voidInternalTransfer(id: number, reason: string): Observable<InternalTransferRow> {
    return this.http.post<InternalTransferRow>(apiUrl(`/accounting/internal-transfers/${id}/void`), { reason });
  }

  override listDirectiveOptions(): Observable<DirectiveOption[]> {
    return this.http
      .get<Array<{ id: number; name: string; kind: string }>>(apiUrl('/governance/directives'))
      .pipe(
        map((rows) => rows.map((row) => ({ id: row.id, name: row.name, kind: row.kind }))),
        catchError(() => of([])),
      );
  }

  override getTreasuryProfile(): Observable<TreasuryProfileView> {
    return this.http.get<TreasuryProfileView>(apiUrl('/accounting/treasury-profile'));
  }

  override saveTreasuryProfile(command: SaveTreasuryProfileCommand): Observable<TreasuryProfileView> {
    return this.http.put<TreasuryProfileView>(apiUrl('/accounting/treasury-profile'), command);
  }

  override applyStandardTemplate(): Observable<ApplyStandardCatalogResult> {
    return this.http.post<ApplyStandardCatalogResult>(apiUrl('/accounting/setup/apply-standard-template'), {});
  }
}
