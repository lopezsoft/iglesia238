import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of } from 'rxjs';
import { BudgetLineRow, SaveBudgetLineCommand } from '../data/budget.models';
import { BudgetRepository } from '../data/budget.repository';
import { BudgetLineDialogComponent } from './budget-line-dialog.component';

class FakeRepository extends BudgetRepository {
  readonly saved: SaveBudgetLineCommand[] = [];

  override saveLine(command: SaveBudgetLineCommand): Observable<BudgetLineRow> {
    this.saved.push(command);
    return of({
      id: 1,
      budgetId: 10,
      accountId: command.accountId,
      accountCode: '550505',
      accountName: 'Eventos juveniles',
      nature: 'EXPENSE',
      fundId: command.fundId,
      fundName: 'Comité de Jóvenes',
      frequency: command.frequency ?? 'MONTHLY',
      monthlyAmount: command.monthlyAmount,
      annualAmount: command.annualAmount,
      executed: 0,
      executionPct: 0,
      overExecuted: false,
      difference: command.annualAmount,
      sharedWith: [],
    });
  }
  override overview(): never {
    throw new Error('not used');
  }
  override deleteLine(): never {
    throw new Error('not used');
  }
  override lineDetail(): never {
    throw new Error('not used');
  }
  override changeStatus(): never {
    throw new Error('not used');
  }
  override setIncomeIncreaseRate(): never {
    throw new Error('not used');
  }
  override copy(): never {
    throw new Error('not used');
  }
  override balancePdf(): never {
    throw new Error('not used');
  }
  override committeesPdf(): never {
    throw new Error('not used');
  }
}

async function render() {
  const repository = new FakeRepository();
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: BudgetRepository, useValue: repository }],
  });
  const fixture = TestBed.createComponent(BudgetLineDialogComponent);
  fixture.componentRef.setInput('type', 'COMMITTEE');
  fixture.componentRef.setInput('year', 2026);
  fixture.componentRef.setInput('accounts', [{ id: 5, label: '550505 · Eventos juveniles', nature: 'EXPENSE' }]);
  fixture.componentRef.setInput('funds', [{ id: 3, label: 'Comité de Jóvenes' }]);
  fixture.componentInstance.open.set(true);
  fixture.detectChanges();
  await fixture.whenStable();
  return {
    fixture,
    repository,
    component: fixture.componentInstance as unknown as {
      form: {
        controls: {
          fundId: { setValue(v: number | null): void };
          accountId: { setValue(v: number | null): void };
          frequency: { setValue(v: 'MONTHLY' | 'BIMONTHLY' | 'QUARTERLY' | 'SEMIANNUAL' | 'ANNUAL'): void };
          periodAmount: { setValue(v: number | null): void };
          annualAmount: { value: number | null; setValue(v: number | null): void };
        };
      };
      onPeriodOrFrequencyChange(): void;
      submit(): Promise<void>;
    },
  };
}

describe('BudgetLineDialogComponent', () => {
  beforeAll(() => {
    HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
      this.removeAttribute('open');
      this.dispatchEvent(new Event('close'));
    };
  });

  it('auto-computes annualAmount from periodAmount and quarterly frequency (x4)', async () => {
    const { fixture, repository, component } = await render();
    component.form.controls.fundId.setValue(3);
    component.form.controls.accountId.setValue(5);
    component.form.controls.frequency.setValue('QUARTERLY');
    component.form.controls.periodAmount.setValue(500_000);
    component.onPeriodOrFrequencyChange();

    expect(component.form.controls.annualAmount.value).toBe(2_000_000);

    await component.submit();

    expect(repository.saved).toEqual([
      {
        id: null,
        year: 2026,
        type: 'COMMITTEE',
        fundId: 3,
        accountId: 5,
        frequency: 'QUARTERLY',
        annualAmount: 2_000_000,
        monthlyAmount: null,
      },
    ]);
    expect(fixture.componentInstance.open()).toBe(false);
  });

  it('keeps monthlyAmount when frequency is MONTHLY', async () => {
    const { repository, component } = await render();
    component.form.controls.fundId.setValue(3);
    component.form.controls.accountId.setValue(5);
    component.form.controls.frequency.setValue('MONTHLY');
    component.form.controls.periodAmount.setValue(300_000);
    component.onPeriodOrFrequencyChange();

    expect(component.form.controls.annualAmount.value).toBe(3_600_000);

    await component.submit();

    expect(repository.saved[0]).toMatchObject({
      frequency: 'MONTHLY',
      annualAmount: 3_600_000,
      monthlyAmount: 300_000,
    });
  });
});
