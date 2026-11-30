import { Observable } from 'rxjs';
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

/**
 * Port of the accounting setup (E-01): funds, chart of accounts and contribution types of the
 * denomination, the opening balances, accounting periods and tithe percentages of the active
 * sede. Writes need budgets.manage (opening a period also accepts cash-transactions.write).
 */
export abstract class AccountingSetupRepository {
  abstract overview(): Observable<SetupOverview>;

  abstract listFunds(): Observable<FundRow[]>;
  abstract saveFund(command: SaveFundCommand): Observable<FundRow>;
  abstract deleteFund(id: number): Observable<void>;

  /** Accounts in tree order (parent first, children by code). */
  abstract listAccounts(): Observable<AccountRow[]>;
  abstract saveAccount(command: SaveAccountCommand): Observable<AccountRow>;
  abstract setAccountActive(id: number, isActive: boolean): Observable<AccountRow>;
  abstract deleteAccount(id: number): Observable<void>;

  abstract listContributionTypes(): Observable<ContributionTypeRow[]>;
  abstract saveContributionType(command: SaveContributionTypeCommand): Observable<ContributionTypeRow>;
  abstract setContributionTypeActive(id: number, isActive: boolean): Observable<ContributionTypeRow>;

  /** Periods of the active sede, newest first (empty for a denomination-wide session). */
  abstract listPeriods(): Observable<PeriodRow[]>;
  /** Opens a month: the first one of a new sede, or the one next to the existing range. */
  abstract openPeriod(command: OpenPeriodCommand): Observable<PeriodRow>;

  /** Tithe percentages, newest first. */
  abstract listTitheRules(): Observable<TitheRuleRow[]>;
  abstract saveTitheRule(command: SaveTitheRuleCommand): Observable<TitheRuleRow>;
  abstract deleteTitheRule(id: number): Observable<void>;

  /** Custody cash boxes, petty cash, bank accounts and digital wallets of the active sede. */
  abstract listTreasuryAccounts(): Observable<TreasuryAccountRow[]>;
  abstract saveTreasuryAccount(command: SaveTreasuryAccountCommand): Observable<TreasuryAccountRow>;
  abstract deleteTreasuryAccount(id: number): Observable<void>;

  /** Year opening matrix (funds & directives vs treasury custody accounts) and live reconciliation. */
  abstract getOpeningMatrix(year: number): Observable<OpeningBalancesMatrix>;
  abstract saveOpeningMatrix(command: SaveOpeningBalancesCommand): Observable<OpeningBalancesMatrix>;

  /** Digital treasury handovers. */
  abstract listTreasuryHandovers(year: number): Observable<TreasuryHandoverRow[]>;
  abstract createTreasuryHandover(command: CreateTreasuryHandoverCommand): Observable<TreasuryHandoverRow>;
  abstract signTreasuryHandover(id: number): Observable<TreasuryHandoverRow>;

  /** Internal transfers (TR) between funds and/or custody accounts. */
  abstract listInternalTransfers(year: number): Observable<InternalTransferRow[]>;
  abstract createInternalTransfer(command: CreateInternalTransferCommand): Observable<InternalTransferRow>;
  abstract voidInternalTransfer(id: number, reason: string): Observable<InternalTransferRow>;

  /** Optional list of active directives for linking custody accounts. */
  abstract listDirectiveOptions(): Observable<DirectiveOption[]>;

  /** Congregation treasury signatories & institutional motto overrides + live resolved fallback. */
  abstract getTreasuryProfile(): Observable<TreasuryProfileView>;
  abstract saveTreasuryProfile(command: SaveTreasuryProfileCommand): Observable<TreasuryProfileView>;

  /** Idempotently installs the standard church funds, hierarchical accounts and contribution types. */
  abstract applyStandardTemplate(): Observable<ApplyStandardCatalogResult>;
}
