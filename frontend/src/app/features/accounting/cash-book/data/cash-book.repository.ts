import { Observable } from 'rxjs';
import { Page } from '../../../../shared/utils/pagination';
import { ExportedFile } from '../../data/accounting-http';
import {
  CashBookOptions,
  CashBookReportFormat,
  CashBookQuery,
  CashBookView,
  CashMovementReceipt,
  CashPeriodOption,
  ConsolidationPreview,
  ConsolidationResult,
  RecordCashTransactionCommand,
  ReverseCashTransactionCommand,
  UnifiedCashBookQuery,
  UnifiedCashBookView,
  VoucherDetail,
  VoucherListItem,
  VoucherQuery,
} from './cash-book.models';

/**
 * Port of Libro de caja (E-04): movements per sede, fund and accounting period. Every call
 * needs cash-transactions.write and a sede scope. Lines are never edited nor deleted: they are
 * corrected with a reversal (same account, fund and amount, opposite direction).
 */
export abstract class CashBookRepository {
  abstract options(): Observable<CashBookOptions>;
  abstract view(query: CashBookQuery): Observable<CashBookView>;
  abstract record(command: RecordCashTransactionCommand): Observable<CashMovementReceipt>;
  abstract reverse(command: ReverseCashTransactionCommand): Observable<CashMovementReceipt>;
  /** Closes an OPEN period (previous ones must be closed) and opens the next month if missing. */
  abstract closePeriod(periodId: number): Observable<CashPeriodOption>;
  /** Contributions of a date still pending consolidation, grouped per account and fund. */
  abstract consolidationPreview(date: string): Observable<ConsolidationPreview>;
  /** Posts one inflow per account and fund with a CI voucher and links the contributions. */
  abstract consolidate(date: string): Observable<ConsolidationResult>;

  /** Vouchers of the sede the user may read (receipts need contributions.read), newest first. */
  abstract vouchers(query: VoucherQuery): Observable<Page<VoucherListItem>>;
  abstract voucher(id: number): Observable<VoucherDetail>;
  /** The receipt or voucher ready to print (PDF). A failure keeps the API's code and message. */
  abstract voucherPdf(id: number): Observable<Blob>;
  /** The whole book of a fund in a month, printable (PDF) or for a spreadsheet (CSV), with the name the API proposes. */
  abstract report(format: CashBookReportFormat, fundId: number, periodId: number): Observable<ExportedFile>;

  /** Unified chronological ledger across all funds (or filtered) by year/month. */
  abstract unified(query: UnifiedCashBookQuery): Observable<UnifiedCashBookView>;
  abstract unifiedReport(
    format: CashBookReportFormat,
    query: Omit<UnifiedCashBookQuery, 'page' | 'pageSize'>,
  ): Observable<ExportedFile>;
}
