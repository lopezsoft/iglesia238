import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { rxResource, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, debounceTime } from 'rxjs';
import { AuthService } from '../../../../core/auth/auth.service';
import { userMessage } from '../../../../core/errors/domain-error';
import { MoneyPipe, formatMoney } from '../../../../shared/pipes/money.pipe';
import { ExportActionsComponent, ExportFormat } from '../../../../shared/ui/export-actions.component';
import {
  EmptyStateComponent,
  ErrorBannerComponent,
  LoadingComponent,
  PaginationComponent,
} from '../../../../shared/ui/feedback.components';
import { SearchableSelectComponent, SearchableSelectOption } from '../../../../shared/ui/searchable-select.component';
import { SegmentedControlComponent, SegmentOption } from '../../../../shared/ui/segmented-control.component';
import { StatCardComponent } from '../../../../shared/ui/stat-card.component';
import { FileDownloadService } from '../../../../shared/utils/file-download.service';
import { CashDirection } from '../../data/accounting.models';
import { CashAccountOption, CashFundOption, CashPeriodOption } from '../data/cash-book.models';
import { CashBookRepository } from '../data/cash-book.repository';

const PAGE_SIZE = 20;

const MONTH_OPTIONS: readonly SearchableSelectOption<number | null>[] = [
  { value: null, label: 'Todo el año' },
  { value: 1, label: 'Enero' },
  { value: 2, label: 'Febrero' },
  { value: 3, label: 'Marzo' },
  { value: 4, label: 'Abril' },
  { value: 5, label: 'Mayo' },
  { value: 6, label: 'Junio' },
  { value: 7, label: 'Julio' },
  { value: 8, label: 'Agosto' },
  { value: 9, label: 'Septiembre' },
  { value: 10, label: 'Octubre' },
  { value: 11, label: 'Noviembre' },
  { value: 12, label: 'Diciembre' },
];

const DIRECTION_OPTIONS: readonly SegmentOption[] = [
  { value: '', label: 'Todos' },
  { value: 'IN', label: 'Entradas' },
  { value: 'OUT', label: 'Salidas' },
];

/** Vista de contabilidad general unificada: todos los fondos en orden cronológico con saldo corrido y exportes. */
@Component({
  selector: 'app-unified-ledger-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DatePipe,
    EmptyStateComponent,
    ErrorBannerComponent,
    ExportActionsComponent,
    LoadingComponent,
    MoneyPipe,
    PaginationComponent,
    SearchableSelectComponent,
    SegmentedControlComponent,
    StatCardComponent,
  ],
  template: `
    <div class="stack">
      <section class="card toolbar" aria-label="Filtros de contabilidad general">
        <div class="field">
          <label for="unified-year">Año</label>
          <app-searchable-select
            selectId="unified-year"
            [options]="yearOptions()"
            [value]="year()"
            (valueChange)="year.set($event ?? defaultYear())"
          />
        </div>
        <div class="field">
          <label for="unified-month">Mes</label>
          <app-searchable-select
            selectId="unified-month"
            [options]="monthOptions"
            [value]="month()"
            (valueChange)="month.set($event)"
          />
        </div>
        <div class="field">
          <label for="unified-fund">Fondo</label>
          <app-searchable-select
            selectId="unified-fund"
            [options]="fundOptions()"
            [value]="fundId()"
            (valueChange)="fundId.set($event)"
          />
        </div>
        <div class="field">
          <label for="unified-account">Cuenta</label>
          <app-searchable-select
            selectId="unified-account"
            [options]="accountOptions()"
            [value]="accountId()"
            (valueChange)="accountId.set($event)"
          />
        </div>
        <app-segmented-control
          [options]="directionOptions"
          [value]="direction()"
          (valueChange)="direction.set($event === 'IN' || $event === 'OUT' ? $event : '')"
          ariaLabel="Sentido"
        />
        <div class="field">
          <label for="unified-search">Buscar (detalle, código o Excel)</label>
          <input
            id="unified-search"
            class="input"
            type="search"
            placeholder="Ej. 41, 571, diezmo, comprobante…"
            [value]="searchText()"
            (input)="onSearch($any($event.target).value)"
          />
        </div>
      </section>

      @if (ledger.error(); as error) {
        <app-error-banner [message]="loadErrorMessage(error)" (retry)="ledger.reload()" />
      } @else if (ledger.isLoading() && !view()) {
        <app-loading label="Cargando contabilidad general unificada…" />
      } @else if (view(); as data) {
        <div class="kpi-grid">
          <app-stat-card icon="banknote" tone="slate" label="Saldo inicial" [value]="money(data.opening)" [hint]="data.fundName" />
          <app-stat-card icon="trending-up" tone="green" label="Entradas" [value]="money(data.income)" [hint]="data.inCount + ' ingresos'" />
          <app-stat-card icon="trending-down" tone="red" label="Salidas" [value]="money(data.expense)" [hint]="data.outCount + ' egresos'" />
          <app-stat-card icon="wallet" tone="cyan" label="Saldo final" [value]="money(data.closing)" [hint]="data.from + ' al ' + data.to" />
        </div>

        <section class="card card--flush" aria-labelledby="unified-title">
          <div class="card__header unified-header">
            <div>
              <h2 id="unified-title">Contabilidad general unificada · {{ data.fundName }}</h2>
              <p class="text-muted text-small">
                Del {{ data.from | date: 'dd/MM/yyyy' }} al {{ data.to | date: 'dd/MM/yyyy' }} · {{ data.totalRows }} movimientos
              </p>
            </div>
            <app-export-actions [formats]="['pdf', 'csv']" [disabled]="downloading()" (export)="download($event)" />
          </div>
          @if (exportError(); as message) {
            <div class="alert alert--danger unified-alert" role="alert">{{ message }}</div>
          }
          @if (data.rows.length === 0) {
            <app-empty-state
              icon="book"
              title="Sin movimientos en esta vista"
              description="Ajusta el mes, fondo o búsqueda para ver los registros cronológicos."
            />
          } @else {
            <div class="table-wrap">
              <table class="table">
                <caption class="visually-hidden">Movimientos cronológicos unificados</caption>
                <thead>
                  <tr>
                    <th scope="col">Fecha</th>
                    <th scope="col">Comprobante</th>
                    <th scope="col">Fondo</th>
                    <th scope="col">Cuenta</th>
                    <th scope="col">Descripción</th>
                    <th scope="col" class="text-right">Entrada</th>
                    <th scope="col" class="text-right">Salida</th>
                    <th scope="col" class="text-right">Saldo</th>
                  </tr>
                </thead>
                <tbody>
                  @for (row of data.rows; track row.id) {
                    <tr [class.text-muted]="row.status !== 'POSTED'">
                      <td>{{ row.postedOn | date: 'dd/MM/yyyy' }}</td>
                      <td class="code">{{ row.voucherCode }}</td>
                      <td>{{ row.fundName }}</td>
                      <td>
                        <span class="mono">{{ row.accountCode }}</span>
                        @if (row.accountLegacyCode) {
                          <span class="chip mono">{{ row.accountLegacyCode }}</span>
                        }
                        <div class="text-small text-muted">{{ row.accountName }}</div>
                      </td>
                      <td>{{ row.description }}</td>
                      <td class="num">{{ row.direction === 'IN' ? (row.amount | money) : '' }}</td>
                      <td class="num">{{ row.direction === 'OUT' ? (row.amount | money) : '' }}</td>
                      <td class="num amount">{{ row.balance | money }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
            @if (data.totalRows > data.pageSize) {
              <div class="unified-footer">
                <app-pagination
                  [page]="data.page"
                  [pageSize]="data.pageSize"
                  [total]="data.totalRows"
                  (pageChange)="page.set($event)"
                />
              </div>
            }
          }
        </section>
      }
    </div>
  `,
  styles: `
    @use 'tokens' as *;
    .unified-header {
      padding: $space-5 $space-5 $space-3;
    }
    .unified-alert {
      margin: 0 $space-5 $space-3;
    }
    .unified-footer {
      padding: $space-3 $space-5;
    }
  `,
})
export class UnifiedLedgerPanelComponent {
  private readonly repository = inject(CashBookRepository);
  private readonly auth = inject(AuthService);
  private readonly downloads = inject(FileDownloadService);

  readonly today = input.required<string>();
  readonly periods = input.required<readonly CashPeriodOption[]>();
  readonly funds = input.required<readonly CashFundOption[]>();
  readonly accounts = input.required<readonly CashAccountOption[]>();

  protected readonly money = formatMoney;
  protected readonly loadErrorMessage = userMessage;
  protected readonly monthOptions = MONTH_OPTIONS;
  protected readonly directionOptions = DIRECTION_OPTIONS;

  protected readonly defaultYear = computed(() => Number(this.today().slice(0, 4)) || new Date().getFullYear());
  protected readonly year = linkedSignal(() => this.defaultYear());
  protected readonly month = signal<number | null>(null);
  protected readonly fundId = signal<number | null>(null);
  protected readonly accountId = signal<number | null>(null);
  protected readonly direction = signal<CashDirection | ''>('');
  protected readonly searchText = signal('');
  protected readonly search = signal('');
  private readonly typedSearch = new Subject<string>();

  protected readonly page = linkedSignal<unknown, number>({
    source: () => [this.year(), this.month(), this.fundId(), this.accountId(), this.direction(), this.search()],
    computation: () => 1,
  });

  protected readonly yearOptions = computed<readonly SearchableSelectOption<number>[]>(() => {
    const years = new Set<number>([this.defaultYear(), ...this.periods().map((p) => p.year)]);
    return [...years]
      .sort((a, b) => b - a)
      .map((y) => ({ value: y, label: String(y) }));
  });

  protected readonly fundOptions = computed<readonly SearchableSelectOption<number | null>[]>(() => [
    { value: null, label: 'Todos los fondos' },
    ...this.funds().map((f) => ({ value: f.id, label: f.name })),
  ]);

  protected readonly accountOptions = computed<readonly SearchableSelectOption<number | null>[]>(() => [
    { value: null, label: 'Todas las cuentas' },
    ...this.accounts().map((a) => ({
      value: a.id,
      label: a.legacyCode ? `${a.code} (${a.legacyCode}) · ${a.name}` : `${a.code} · ${a.name}`,
    })),
  ]);

  protected readonly ledger = rxResource({
    params: () => ({
      tenant: this.auth.tenant(),
      year: this.year(),
      month: this.month(),
      fundId: this.fundId(),
      accountId: this.accountId(),
      direction: this.direction() || undefined,
      search: this.search() || undefined,
      page: this.page(),
      pageSize: PAGE_SIZE,
    }),
    stream: ({ params }) =>
      this.repository.unified({
        year: params.year,
        month: params.month,
        fundId: params.fundId,
        accountId: params.accountId,
        direction: params.direction,
        search: params.search,
        page: params.page,
        pageSize: params.pageSize,
      }),
  });

  protected readonly view = computed(() => (this.ledger.hasValue() ? this.ledger.value() : undefined));
  protected readonly downloading = signal(false);
  protected readonly exportError = signal<string | null>(null);

  constructor() {
    this.typedSearch.pipe(debounceTime(350), takeUntilDestroyed()).subscribe((text) => this.search.set(text.trim()));
  }

  protected onSearch(text: string): void {
    this.searchText.set(text);
    this.typedSearch.next(text);
  }

  protected download(format: ExportFormat): void {
    if (this.downloading() || (format !== 'pdf' && format !== 'csv')) {
      return;
    }
    this.downloading.set(true);
    this.exportError.set(null);
    this.repository
      .unifiedReport(format, {
        year: this.year(),
        month: this.month(),
        fundId: this.fundId(),
        accountId: this.accountId(),
        direction: this.direction() || undefined,
        search: this.search() || undefined,
      })
      .subscribe({
        next: (file) => {
          this.downloads.save(file.blob, file.filename);
          this.downloading.set(false);
        },
        error: (error: unknown) => {
          this.exportError.set(userMessage(error));
          this.downloading.set(false);
        },
      });
  }
}
