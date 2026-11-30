import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { DomainError } from '../../../core/errors/domain-error';
import { AccountingSetupPage } from './accounting-setup.page';
import {
  AccountRow,
  ContributionTypeRow,
  DirectiveOption,
  FundRow,
  InternalTransferRow,
  OpeningBalancesMatrix,
  PeriodRow,
  SetupOverview,
  TitheRuleRow,
  TreasuryAccountRow,
  TreasuryHandoverRow,
} from './data/accounting-setup.models';
import { AccountingSetupRepository } from './data/accounting-setup.repository';

const OVERVIEW: SetupOverview = {
  today: '2026-11-02',
  year: 2026,
  activeFunds: 1,
  totalFunds: 1,
  openingTotal: 1_000_000,
  currentPeriod: null,
  congregationScoped: true,
  scopeLabel: 'Sede Central',
  periodsCount: 0,
  titheRule: null,
};

class FakeRepository extends AccountingSetupRepository {
  overview$: Observable<SetupOverview> = of(OVERVIEW);
  funds$: Observable<FundRow[]> | null = null;
  periods: PeriodRow[] = [];
  rules: TitheRuleRow[] = [];

  overview(): Observable<SetupOverview> {
    return this.overview$;
  }
  listFunds(): Observable<FundRow[]> {
    return (
      this.funds$ ??
      of([
        {
          id: 1,
          denominationId: 1,
          congregationId: 10,
          directiveId: null,
          directiveName: null,
          name: 'Fondo Local',
          isActive: true,
          openingBalance: 1_000_000,
          openingLocked: false,
          inUse: false,
        },
      ])
    );
  }
  saveFund(): Observable<FundRow> {
    throw new Error('not used');
  }
  deleteFund(): Observable<void> {
    throw new Error('not used');
  }
  listAccounts(): Observable<AccountRow[]> {
    return of([]);
  }
  saveAccount(): Observable<AccountRow> {
    throw new Error('not used');
  }
  setAccountActive(): Observable<AccountRow> {
    throw new Error('not used');
  }
  deleteAccount(): Observable<void> {
    throw new Error('not used');
  }
  listContributionTypes(): Observable<ContributionTypeRow[]> {
    return of([]);
  }
  saveContributionType(): Observable<ContributionTypeRow> {
    throw new Error('not used');
  }
  setContributionTypeActive(): Observable<ContributionTypeRow> {
    throw new Error('not used');
  }
  listPeriods(): Observable<PeriodRow[]> {
    return of(this.periods);
  }
  openPeriod(): Observable<PeriodRow> {
    throw new Error('not used');
  }
  listTitheRules(): Observable<TitheRuleRow[]> {
    return of(this.rules);
  }
  saveTitheRule(): Observable<TitheRuleRow> {
    throw new Error('not used');
  }
  deleteTitheRule(): Observable<void> {
    throw new Error('not used');
  }
  listTreasuryAccounts(): Observable<TreasuryAccountRow[]> {
    return of([
      {
        id: 11,
        denominationId: 1,
        congregationId: 10,
        kind: 'CASH_BOX',
        name: 'Caja General',
        institutionName: null,
        accountMask: null,
        currencyCode: 'COP',
        responsibleName: 'Lewis',
        directiveId: null,
        directiveName: null,
        isActive: true,
        openingBalance: 1_000_000,
        inUse: true,
      },
    ]);
  }
  saveTreasuryAccount(): Observable<TreasuryAccountRow> {
    throw new Error('not used');
  }
  deleteTreasuryAccount(): Observable<void> {
    throw new Error('not used');
  }
  getOpeningMatrix(year: number): Observable<OpeningBalancesMatrix> {
    return of({
      year,
      congregationScoped: true,
      hasClosedPeriodsInYear: false,
      effectiveOn: `${year}-01-01`,
      actaReference: 'Acta 01',
      funds: [
        {
          fundId: 1,
          fundName: 'Fondo Local',
          congregationId: 10,
          directiveName: null,
          isActive: true,
          amount: 1_000_000,
          openingLocked: false,
          effectiveOn: `${year}-01-01`,
          source: 'INITIAL_ONBOARDING',
          actaReference: 'Acta 01',
          notes: null,
        },
      ],
      treasuryAccounts: [
        {
          treasuryAccountId: 11,
          name: 'Caja General',
          kind: 'CASH_BOX',
          currencyCode: 'COP',
          directiveName: null,
          isActive: true,
          amount: 1_000_000,
          effectiveOn: `${year}-01-01`,
          actaReference: 'Acta 01',
          notes: null,
        },
      ],
      reconciliation: { totalFunds: 1_000_000, totalTreasuryAccounts: 1_000_000, difference: 0, isBalanced: true },
      latestHandover: null,
    });
  }
  saveOpeningMatrix(): Observable<OpeningBalancesMatrix> {
    throw new Error('not used');
  }
  listTreasuryHandovers(): Observable<TreasuryHandoverRow[]> {
    return of([]);
  }
  createTreasuryHandover(): Observable<TreasuryHandoverRow> {
    throw new Error('not used');
  }
  signTreasuryHandover(): Observable<TreasuryHandoverRow> {
    throw new Error('not used');
  }
  listInternalTransfers(): Observable<InternalTransferRow[]> {
    return of([
      {
        id: 50,
        voucherCode: 'TR-2026-00001',
        postedOn: '2026-02-01',
        amount: 200_000,
        fromFundId: null,
        fromFundName: null,
        toFundId: null,
        toFundName: null,
        fromTreasuryAccountId: 11,
        fromTreasuryAccountName: 'Caja General',
        toTreasuryAccountId: 12,
        toTreasuryAccountName: 'Bancolombia Ahorros',
        description: 'Consignación al banco',
        voidedAt: null,
        voidReason: null,
      },
    ]);
  }
  createInternalTransfer(): Observable<InternalTransferRow> {
    throw new Error('not used');
  }
  voidInternalTransfer(): Observable<InternalTransferRow> {
    throw new Error('not used');
  }
  listDirectiveOptions(): Observable<DirectiveOption[]> {
    return of([]);
  }
  getTreasuryProfile() {
    return of({
      congregationId: 10,
      pastorName: null,
      pastorDocument: null,
      pastorDocumentPlace: null,
      treasurerName: null,
      fiscalName: null,
      motto: null,
      resolved: {
        pastorName: null,
        pastorDocument: null,
        pastorDocumentPlace: null,
        treasurerName: null,
        fiscalName: null,
        motto: null,
      },
    });
  }
  saveTreasuryProfile() {
    return this.getTreasuryProfile();
  }
  applyStandardTemplate() {
    return of({
      createdFunds: 8,
      skippedFunds: 1,
      createdAccounts: 84,
      updatedAccounts: 0,
      skippedAccounts: 25,
      createdContributionTypes: 11,
      skippedContributionTypes: 0,
    });
  }
}

async function render(repository = new FakeRepository(), permissions: string[] = ['budgets.manage']) {
  const auth = {
    can: (permission: string) => permissions.includes(permission),
    tenant: signal({ denominationId: 1, congregationId: 10 }),
  };
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: AccountingSetupRepository, useValue: repository }, { provide: AuthService, useValue: auth }],
  });
  const fixture = TestBed.createComponent(AccountingSetupPage);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, element: fixture.nativeElement as HTMLElement };
}

function tabButton(element: HTMLElement, title: string): HTMLButtonElement {
  const found = [...element.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((tab) => tab.textContent?.includes(title));
  if (!found) {
    throw new Error(`No tab "${title}"`);
  }
  return found;
}

describe('AccountingSetupPage', () => {
  beforeAll(() => {
    HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
      this.removeAttribute('open');
      this.dispatchEvent(new Event('close'));
    };
  });

  it('warns about what a new sede is missing: its period and the tithe percentages', async () => {
    const { element } = await render();

    const text = element.textContent ?? '';
    expect(text).toContain('no tiene abierto el periodo del mes en curso');
    expect(text).toContain('Falta definir los porcentajes de liquidación del diezmo');
    expect(text).toContain('Sin definir');
    expect(text).not.toContain('Selecciona una sede');
  });

  it('warns to verify or load opening balances before opening the first period when openingTotal is zero', async () => {
    const repo = new FakeRepository();
    repo.overview$ = of({ ...OVERVIEW, openingTotal: 0, periodsCount: 0 });
    const { element } = await render(repo);

    expect(element.textContent ?? '').toContain(
      'Antes de abrir el primer periodo y registrar movimientos, verifica o carga el saldo inicial de cada fondo o comité.',
    );
  });

  it('shows visible lock indicators on funds and sums opening balances across listed funds', async () => {
    const repo = new FakeRepository();
    repo.funds$ = of([
      {
        id: 1,
        denominationId: 1,
        congregationId: 10,
        directiveId: null,
        directiveName: null,
        name: 'Fondo Local',
        isActive: true,
        openingBalance: 1_000_000,
        openingLocked: false,
        inUse: false,
      },
      {
        id: 2,
        denominationId: 1,
        congregationId: 10,
        directiveId: 5,
        directiveName: 'Comité Pro-Templo',
        name: 'Comité Pro-Templo',
        isActive: false,
        openingBalance: 250_000,
        openingLocked: true,
        inUse: true,
      },
    ]);
    const { element } = await render(repo);

    const text = element.textContent ?? '';
    expect(text).toContain('Editable');
    expect(text).toContain('Bloqueado');
    expect(text).toContain('Sede local');
    expect(text).toContain('Directiva: Comité Pro-Templo');
    expect(text).toContain('Total saldos iniciales 2026');
  });

  it('shows the percentages in force and no warning once everything is configured', async () => {
    const repository = new FakeRepository();
    repository.overview$ = of({
      ...OVERVIEW,
      currentPeriod: { year: 2026, month: 11, status: 'OPEN', label: 'Noviembre 2026' },
      periodsCount: 1,
      titheRule: {
        id: 1,
        denominationId: 1,
        effectiveFrom: '2026-01-01',
        nationalShareRate: 0.21,
        localFundRate: 0.03,
        inForce: true,
        inUse: false,
      },
    });

    const { element } = await render(repository);

    expect(element.textContent).toContain('21 % + 3 %');
    expect(element.textContent).not.toContain('Falta definir');
    expect(element.querySelector('.todos')).toBeNull();
  });

  it('offers the first period in the periods tab, and the percentages in the tithe tab', async () => {
    const { fixture, element } = await render();

    tabButton(element, 'Periodos').click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(element.textContent).toContain('Esta sede aún no tiene periodos contables');
    expect(element.textContent).toContain('Abrir el primer periodo');

    tabButton(element, 'Diezmo').click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(element.textContent).toContain('Aún no se han definido los porcentajes del diezmo');
    expect(element.textContent).toContain('Nuevo porcentaje');
  });

  it('hides the writing buttons from a role without budgets.manage', async () => {
    const { element } = await render(new FakeRepository(), []);

    expect(element.textContent).toContain('Solo lectura');
    expect(element.querySelector('app-page-header .btn--primary')).toBeNull();
  });

  it('draws the error banner, not a blank page, when the overview fails', async () => {
    const repository = new FakeRepository();
    repository.overview$ = throwError(() => new DomainError('SERVER_ERROR', 'El servidor no pudo completar la operación.', 500));

    const { element } = await render(repository);

    expect(element.querySelector('app-error-banner')).not.toBeNull();
    expect(element.textContent).toContain('No fue posible cargar el resumen de la configuración.');
    // The page header falls back to its generic text instead of throwing.
    expect(element.querySelector('h1')?.textContent).toContain('Configuración contable');
  });

  it('keeps the tabs on screen when one list fails to load', async () => {
    const repository = new FakeRepository();
    repository.funds$ = throwError(() => new DomainError('SERVER_ERROR', 'No pudimos leer los fondos.', 500));

    const { element } = await render(repository);

    expect(tabButton(element, 'Fondos')).toBeTruthy();
    expect(element.querySelector('app-error-banner')).not.toBeNull();
    // The other tabs keep working.
    expect(tabButton(element, 'Periodos')).toBeTruthy();
  });

  it('displays the opening balance matrix reconciliation, treasury accounts and internal transfers tabs', async () => {
    const { fixture, element } = await render();

    tabButton(element, 'Saldos iniciales').click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(element.textContent).toContain('Cuadre exacto');
    expect(element.textContent).toContain('Total en Cajas y Bancos');
    expect(element.textContent).toContain('Caja General');

    tabButton(element, 'Cajas y bancos').click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(element.textContent).toContain('Cajas, cuentas bancarias y billeteras');
    expect(element.textContent).toContain('Caja General');

    tabButton(element, 'Transferencias').click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(element.textContent).toContain('TR-2026-00001');
    expect(element.textContent).toContain('Consignación al banco');
  });

  it('offers the Catálogo eclesiástico trigger inside the Plan de cuentas tab', async () => {
    const { fixture, element } = await render();

    tabButton(element, 'Plan de cuentas').click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const trigger = [...element.querySelectorAll<HTMLButtonElement>('app-accounts-tree button')].find((btn) =>
      btn.textContent?.includes('Catálogo eclesiástico'),
    );
    expect(trigger).toBeTruthy();
  });

  it('applies the standard catalog and reports exact created and preserved counts', async () => {
    const { fixture, element } = await render();

    const openBtn = [...element.querySelectorAll<HTMLButtonElement>('app-page-header button')].find((btn) =>
      btn.textContent?.includes('Catálogo eclesiástico'),
    )!;
    openBtn.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const confirmBtn = [...element.querySelectorAll<HTMLButtonElement>('app-dialog button')].find(
      (btn) => btn.textContent?.trim() === 'Cargar catálogo',
    )!;
    confirmBtn.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(element.textContent).toContain('Se crearon 8 fondos, 84 cuentas y 11 tipos de aporte');
    expect(element.textContent).toContain('se conservaron 26 registros ya existentes');
  });
});
