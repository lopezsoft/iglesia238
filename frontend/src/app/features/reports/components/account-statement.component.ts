import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import { ExportActionsComponent, ExportFormat } from '../../../shared/ui/export-actions.component';
import {
  FinancialReport,
  ReportAccountGroup,
  ReportAccountSummaryRow,
} from '../data/reports.models';

export interface AccountSummaryExportRequest {
  readonly format: 'pdf' | 'csv';
  readonly includeZero: boolean;
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

function fallbackGroups(report: FinancialReport): ReportAccountGroup[] {
  const byNature = (nature: 'INCOME' | 'EXPENSE', code: string, name: string): ReportAccountGroup | null => {
    const rows: ReportAccountSummaryRow[] = report.accounts
      .filter((a) => a.nature === nature)
      .map((a) => ({ ...a, legacyCode: null, parentCode: code, parentName: name }));
    if (rows.length === 0) {
      return null;
    }
    return {
      groupCode: code,
      groupName: name,
      nature,
      total: roundMoney(rows.reduce((sum, r) => sum + r.amount, 0)),
      rows,
    };
  };
  return [byNature('INCOME', '4', 'Ingresos'), byNature('EXPENSE', '5', 'Egresos')].filter(
    (g): g is ReportAccountGroup => g !== null,
  );
}

/** "Estado de resultados por cuenta / Resumen de cuentas" agrupado por categoría contable. */
@Component({
  selector: 'app-account-statement',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, ExportActionsComponent, MoneyPipe],
  styleUrl: './report-section.scss',
  template: `
    <section class="card" aria-labelledby="accounts-title">
      <header class="card__header">
        <div>
          <h2 id="accounts-title" class="section-title">Resumen de cuentas por categoría</h2>
          <p class="text-muted text-small">
            Del {{ report().query.from | date: 'dd/MM/yyyy' }} al {{ report().query.to | date: 'dd/MM/yyyy' }} · las reversas
            descuentan de la cuenta que corrigen
          </p>
        </div>
        <div class="cluster">
          @if (zeroCount() > 0) {
            <label class="checkbox text-small" for="accounts-show-zero">
              <input
                id="accounts-show-zero"
                type="checkbox"
                [checked]="showZero()"
                (change)="showZero.set($any($event.target).checked)"
              />
              <span>Mostrar cuentas en $0 ({{ zeroCount() }})</span>
            </label>
          }
          <app-export-actions [formats]="['pdf', 'csv']" [disabled]="exporting()" (export)="emitExport($event)" />
        </div>
      </header>

      @if (sections().every((s) => s.groups.length === 0)) {
        <p class="text-muted">No hay movimientos de caja en el periodo.</p>
      } @else {
        @for (section of sections(); track section.key) {
          @if (section.groups.length > 0) {
            <div class="table-wrap">
              <table class="table">
                <caption class="visually-hidden">
                  {{ section.title }} del periodo agrupados por categoría
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Código</th>
                    <th scope="col">{{ section.title }}</th>
                    <th scope="col" class="text-right">Valor</th>
                  </tr>
                </thead>
                <tbody>
                  @for (group of section.groups; track group.groupCode) {
                    <tr class="statement-group-row">
                      <td class="code"><strong>{{ group.groupCode }}</strong></td>
                      <td colspan="2"><strong>{{ group.groupName }}</strong></td>
                    </tr>
                    @for (row of group.rows; track row.accountId) {
                      <tr [class.text-muted]="row.amount === 0">
                        <td class="code">
                          {{ row.code }}
                          @if (row.legacyCode) {
                            <span class="chip mono">{{ row.legacyCode }}</span>
                          }
                        </td>
                        <td>{{ row.name }}</td>
                        <td class="num">{{ row.amount | money }}</td>
                      </tr>
                    }
                    <tr class="statement-subtotal-row">
                      <td></td>
                      <td class="text-small"><strong>Subtotal {{ group.groupName }}</strong></td>
                      <td class="num"><strong>{{ group.total | money }}</strong></td>
                    </tr>
                  }
                </tbody>
                <tfoot>
                  <tr>
                    <td colspan="2">Total {{ section.title.toLowerCase() }}</td>
                    <td class="num">{{ section.total | money }}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          }
        }
        <p class="result text-small">
          Resultado del periodo (ingresos − egresos): <strong class="amount">{{ report().totals.balance | money }}</strong>
        </p>
      }
    </section>
  `,
})
export class AccountStatementComponent {
  readonly report = input.required<FinancialReport>();
  readonly exporting = input(false);
  readonly exportSummary = output<AccountSummaryExportRequest>();

  protected readonly showZero = signal(false);
  protected readonly zeroCount = computed(() => this.report().zeroAccounts?.length ?? 0);

  protected readonly mergedGroups = computed<readonly ReportAccountGroup[]>(() => {
    const rep = this.report();
    const base = rep.accountGroups ? [...rep.accountGroups] : fallbackGroups(rep);
    const zeros = this.showZero() ? (rep.zeroAccounts ?? []) : [];
    if (zeros.length === 0) {
      return base;
    }

    const map = new Map<
      string,
      { groupCode: string; groupName: string; nature: 'INCOME' | 'EXPENSE'; rows: ReportAccountSummaryRow[] }
    >();
    for (const group of base) {
      map.set(`${group.nature}:${group.groupCode}`, {
        groupCode: group.groupCode,
        groupName: group.groupName,
        nature: group.nature,
        rows: [...group.rows],
      });
    }
    for (const zero of zeros) {
      const groupCode = zero.parentCode ?? (zero.nature === 'INCOME' ? '4' : '5');
      const groupName = zero.parentName ?? (zero.nature === 'INCOME' ? 'Ingresos' : 'Egresos');
      const key = `${zero.nature}:${groupCode}`;
      const existing = map.get(key) ?? { groupCode, groupName, nature: zero.nature, rows: [] };
      existing.rows.push(zero);
      map.set(key, existing);
    }
    return [...map.values()]
      .map((g) => {
        const rows = [...g.rows].sort((a, b) => a.code.localeCompare(b.code));
        return {
          groupCode: g.groupCode,
          groupName: g.groupName,
          nature: g.nature,
          total: roundMoney(rows.reduce((sum, r) => sum + r.amount, 0)),
          rows,
        };
      })
      .sort((a, b) => a.groupCode.localeCompare(b.groupCode));
  });

  protected readonly sections = computed(() => {
    const groups = this.mergedGroups();
    const ofNature = (nature: 'INCOME' | 'EXPENSE') => groups.filter((g) => g.nature === nature);
    const totalOf = (list: readonly ReportAccountGroup[]) => roundMoney(list.reduce((sum, g) => sum + g.total, 0));
    const income = ofNature('INCOME');
    const expense = ofNature('EXPENSE');
    return [
      { key: 'income', title: 'Ingresos', groups: income, total: totalOf(income) },
      { key: 'expense', title: 'Egresos', groups: expense, total: totalOf(expense) },
    ];
  });

  protected emitExport(format: ExportFormat): void {
    if (format === 'pdf' || format === 'csv') {
      this.exportSummary.emit({ format, includeZero: this.showZero() });
    }
  }
}
