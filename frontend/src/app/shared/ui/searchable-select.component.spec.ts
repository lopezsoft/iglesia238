import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { DialogComponent } from './dialog.component';
import { SearchableSelectComponent, SearchableSelectOption } from './searchable-select.component';
import {
  pickSearchableSelect,
  readSearchableSelectOptions,
  searchableSelectTrigger,
} from './searchable-select.testing';

const SAMPLE_OPTIONS: readonly SearchableSelectOption<string | null>[] = [
  { value: null, label: 'Todas las sedes' },
  { value: 'BOG', label: 'Sede Bogotá Norte', hint: 'Distrito Centro', group: 'Colombia' },
  { value: 'MDE', label: 'Sede Medellín Laureles', keywords: 'Antioquia', group: 'Colombia' },
  { value: 'CLO', label: 'Sede Cali Sur (cerrada)', disabled: true, group: 'Colombia' },
];

@Component({
  imports: [ReactiveFormsModule, SearchableSelectComponent],
  template: `
    <label for="cva-select">Sede *</label>
    <app-searchable-select
      selectId="cva-select"
      placeholder="Selecciona una sede"
      [options]="options()"
      [formControl]="control"
      [clearable]="clearable()"
      [fallbackLabel]="fallbackLabel()"
      (valueChange)="onValueChange($event)"
    />
  `,
})
class ReactiveHostComponent {
  readonly control = new FormControl<string | null>(null, Validators.required);
  readonly options = signal<readonly SearchableSelectOption<string | null>[]>(SAMPLE_OPTIONS);
  readonly clearable = signal(false);
  readonly fallbackLabel = signal<string | null>(null);
  readonly changes: (string | null)[] = [];
  readonly controlValuesOnEmit: (string | null)[] = [];

  onValueChange(value: string | null): void {
    this.changes.push(value);
    this.controlValuesOnEmit.push(this.control.value);
  }
}

@Component({
  imports: [FormsModule, SearchableSelectComponent],
  template: `
    <app-searchable-select
      selectId="ngmodel-select"
      [options]="options"
      [(ngModel)]="selected"
      [disabled]="disabled()"
    />
  `,
})
class NgModelHostComponent {
  selected = 2026;
  readonly disabled = signal(false);
  readonly options: readonly SearchableSelectOption<number>[] = [
    { value: 2025, label: '2025' },
    { value: 2026, label: '2026' },
    { value: 2027, label: '2027' },
  ];
}

@Component({
  imports: [SearchableSelectComponent],
  template: `
    <app-searchable-select
      selectId="standalone-select"
      [options]="options()"
      [value]="value()"
      [loading]="loading()"
      [remoteSearch]="remoteSearch()"
      [clearable]="true"
      [emptyValue]="''"
      (valueChange)="onValue($event)"
      (searchChange)="searches.push($event)"
    />
  `,
})
class StandaloneHostComponent {
  readonly value = signal('A');
  readonly rejectChange = signal(false);
  readonly loading = signal(false);
  readonly remoteSearch = signal(false);
  readonly options = signal<readonly SearchableSelectOption<string>[]>([
    { value: '', label: 'Todos' },
    { value: 'A', label: 'Opción Alfa' },
    { value: 'B', label: 'Opción Beta' },
  ]);
  readonly searches: string[] = [];

  onValue(next: string): void {
    if (!this.rejectChange()) {
      this.value.set(next);
    }
  }
}

@Component({
  imports: [DialogComponent, SearchableSelectComponent],
  template: `
    <app-dialog [(open)]="dialogOpen" title="Prueba diálogo">
      <app-searchable-select selectId="dlg-select" [options]="options" [value]="picked()" (valueChange)="picked.set($event)" />
    </app-dialog>
  `,
})
class DialogEscapeHostComponent {
  readonly dialogOpen = signal(true);
  readonly picked = signal('1');
  readonly options: readonly SearchableSelectOption<string>[] = [
    { value: '1', label: 'Uno' },
    { value: '2', label: 'Dos' },
  ];
}

describe('SearchableSelectComponent', () => {
  beforeAll(() => {
    HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
      this.removeAttribute('open');
      this.dispatchEvent(new Event('close'));
    };
  });

  it('integrates with Reactive Forms (CVA), syncs FormControl before valueChange, and supports disabled state', async () => {
    const fixture = TestBed.createComponent(ReactiveHostComponent);
    await fixture.whenStable();
    const host = fixture.componentInstance;
    const element = fixture.nativeElement as HTMLElement;

    const compEl = element.querySelector('app-searchable-select')!;
    expect(compEl.getAttribute('title')).toBeNull();
    expect(searchableSelectTrigger(element, 'cva-select').getAttribute('title')).toBeNull();

    // Pick option via helper and verify synchronous FormControl update before valueChange
    host.changes.length = 0;
    host.controlValuesOnEmit.length = 0;
    pickSearchableSelect(fixture, 'cva-select', 'MDE');
    await fixture.whenStable();
    expect(host.controlValuesOnEmit).toEqual(['MDE']);
    expect(host.control.value).toBe('MDE');
    expect(host.changes).toEqual(['MDE']);
    expect(searchableSelectTrigger(element, 'cva-select').textContent).toContain('Sede Medellín Laureles');

    // Programmatic writeValue updates label
    host.control.setValue('BOG');
    await fixture.whenStable();
    expect(searchableSelectTrigger(element, 'cva-select').textContent).toContain('Sede Bogotá Norte');

    // setDisabledState disables trigger
    host.control.disable();
    await fixture.whenStable();
    expect(searchableSelectTrigger(element, 'cva-select').disabled).toBe(true);
    expect(compEl).toBeTruthy();
  });

  it('supports diacritic-insensitive multi-token filtering, keywords, groups and disabled options', async () => {
    const fixture = TestBed.createComponent(ReactiveHostComponent);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    const trigger = searchableSelectTrigger(element, 'cva-select');
    trigger.click();
    fixture.detectChanges();

    expect(element.querySelectorAll('.searchable-select__group')).toHaveLength(1);
    const search = element.querySelector<HTMLInputElement>('.searchable-select__search-input')!;
    // Search without accent for "Bogotá" + token from hint/label
    search.value = 'bogota distrito';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const visible = Array.from(element.querySelectorAll<HTMLElement>('[role="option"]'));
    expect(visible).toHaveLength(1);
    expect(visible[0].getAttribute('data-value')).toBe('BOG');

    // Search by keyword
    search.value = 'antioquia';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(element.querySelectorAll('[role="option"]')).toHaveLength(1);
    expect(element.querySelector('[role="option"]')?.getAttribute('data-value')).toBe('MDE');

    // Disabled option cannot be picked
    search.value = 'cerrada';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    const disabledOpt = element.querySelector<HTMLElement>('[role="option"]')!;
    expect(disabledOpt.getAttribute('aria-disabled')).toBe('true');
    disabledOpt.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.control.value).toBeNull();
    expect(element.querySelector('.searchable-select__panel')).not.toBeNull();
  });

  it('supports keyboard navigation, type-ahead when closed, and Escape inside <dialog> without closing the dialog', async () => {
    const fixture = TestBed.createComponent(DialogEscapeHostComponent);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const trigger = searchableSelectTrigger(element, 'dlg-select');

    // Type-ahead opens panel and filters immediately
    trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'd', bubbles: true, cancelable: true }));
    fixture.detectChanges();
    const search = element.querySelector<HTMLInputElement>('.searchable-select__search-input')!;
    expect(search.value).toBe('d');
    expect(element.querySelectorAll('[role="option"]')).toHaveLength(1);

    // Pressing Escape closes the select panel without closing the parent <app-dialog>
    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(element.querySelector('.searchable-select__panel')).toBeNull();
    expect(fixture.componentInstance.dialogOpen()).toBe(true);

    // Arrow navigation + Enter picks the highlighted option
    trigger.click();
    fixture.detectChanges();
    const input = element.querySelector<HTMLInputElement>('.searchable-select__search-input')!;
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(fixture.componentInstance.picked()).toBe('2');
  });

  it('supports [(ngModel)] two-way binding and dynamic option updates', async () => {
    const fixture = TestBed.createComponent(NgModelHostComponent);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    expect(searchableSelectTrigger(element, 'ngmodel-select').textContent).toContain('2026');
    pickSearchableSelect(fixture, 'ngmodel-select', 2027);
    await fixture.whenStable();
    expect(fixture.componentInstance.selected).toBe(2027);

    const rendered = readSearchableSelectOptions(fixture, 'ngmodel-select');
    expect(rendered.map((item) => item.label)).toEqual(['2025', '2026', '2027']);
  });

  it('handles standalone controlled value, revert when parent ignores change, clearable button, loading and remoteSearch', async () => {
    const fixture = TestBed.createComponent(StandaloneHostComponent);
    await fixture.whenStable();
    const host = fixture.componentInstance;
    const element = fixture.nativeElement as HTMLElement;

    expect(searchableSelectTrigger(element, 'standalone-select').textContent).toContain('Opción Alfa');

    // Controlled revert
    host.rejectChange.set(true);
    pickSearchableSelect(fixture, 'standalone-select', 'B');
    await fixture.whenStable();
    expect(host.value()).toBe('A');
    expect(searchableSelectTrigger(element, 'standalone-select').textContent).toContain('Opción Alfa');

    // Clearable resets to emptyValue ''
    host.rejectChange.set(false);
    element.querySelector<HTMLButtonElement>('.searchable-select__clear')!.click();
    await fixture.whenStable();
    expect(host.value()).toBe('');

    // Loading & remoteSearch keep server-supplied options without client filtering
    host.remoteSearch.set(true);
    host.loading.set(true);
    host.options.set([]);
    await fixture.whenStable();
    searchableSelectTrigger(element, 'standalone-select').click();
    fixture.detectChanges();
    expect(element.querySelector('.searchable-select__empty')?.textContent).toContain('Cargando opciones');

    const input = element.querySelector<HTMLInputElement>('.searchable-select__search-input')!;
    input.value = 'xyz';
    input.dispatchEvent(new Event('input'));
    expect(host.searches).toEqual(['xyz']);
  });

  it('displays fallbackLabel when current value is not in options yet and never uses native title attributes', async () => {
    const fixture = TestBed.createComponent(ReactiveHostComponent);
    fixture.componentInstance.fallbackLabel.set('Cartagena de Indias (Bolívar)');
    fixture.componentInstance.control.setValue('13001');
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    expect(searchableSelectTrigger(element, 'cva-select').textContent).toContain('Cartagena de Indias (Bolívar)');
    expect(element.querySelectorAll('[title]')).toHaveLength(0);
  });
});
