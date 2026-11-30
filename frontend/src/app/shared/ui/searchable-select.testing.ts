import { ComponentFixture } from '@angular/core/testing';

export type SearchableSelectMatcher =
  | string
  | number
  | { readonly index: number }
  | { readonly label: string };

export interface RenderedSearchableSelectOption {
  readonly value: string;
  readonly label: string;
  readonly hint: string | null;
  readonly disabled: boolean;
}

function escapeId(selectorOrId: string): string {
  return selectorOrId.startsWith('#') ? selectorOrId : `#${selectorOrId}`;
}

function escapeCssSelector(selectorOrId: string): string {
  if (selectorOrId.startsWith('#')) {
    const id = selectorOrId.slice(1);
    return `#${CSS.escape(id)}`;
  }
  return `#${CSS.escape(selectorOrId)}`;
}

/** Finds the combobox trigger button for a `<app-searchable-select>` by its `selectId` or `#id` selector. */
export function searchableSelectTrigger(root: ParentNode, selectorOrId: string): HTMLButtonElement {
  const selector = selectorOrId.includes(' ') || selectorOrId.startsWith('[')
    ? selectorOrId
    : escapeCssSelector(selectorOrId);
  const trigger = root.querySelector<HTMLButtonElement>(selector);
  if (!trigger) {
    throw new Error(`Missing searchable-select trigger for ${escapeId(selectorOrId)}`);
  }
  return trigger;
}

function findPanelForTrigger(root: ParentNode, trigger: HTMLButtonElement): HTMLElement {
  const wrapper = trigger.closest('app-searchable-select');
  const panel = wrapper?.querySelector<HTMLElement>('.searchable-select__panel');
  if (!panel) {
    const listId = trigger.getAttribute('aria-controls');
    const byList = listId ? root.querySelector<HTMLElement>(`#${CSS.escape(listId)}`)?.closest<HTMLElement>('.searchable-select__panel') : null;
    if (!byList) {
      throw new Error(`Searchable-select panel did not open for trigger#${trigger.id}`);
    }
    return byList;
  }
  return panel;
}

/** Opens the dropdown, picks a matching option by value, label or index, and triggers change detection. */
export function pickSearchableSelect(
  fixture: ComponentFixture<unknown>,
  selectorOrId: string,
  matcher: SearchableSelectMatcher,
): void {
  const root = fixture.nativeElement as HTMLElement;
  const trigger = searchableSelectTrigger(root, selectorOrId);
  if (trigger.getAttribute('aria-expanded') !== 'true') {
    trigger.click();
    fixture.detectChanges();
  }
  const panel = findPanelForTrigger(root, trigger);
  const options = Array.from(panel.querySelectorAll<HTMLElement>('[role="option"]'));

  let target: HTMLElement | undefined;
  if (typeof matcher === 'object') {
    if ('index' in matcher) {
      target = options[matcher.index];
    } else {
      const needle = matcher.label.trim().toLowerCase();
      target = options.find((el) => {
        const labelEl = el.querySelector('.searchable-select__option-label');
        const text = (labelEl?.textContent ?? el.textContent ?? '').trim().toLowerCase();
        return text === needle || text.includes(needle);
      });
    }
  } else {
    const valueStr = String(matcher);
    target = options.find((el) => el.getAttribute('data-value') === valueStr);
  }

  if (!target) {
    const available = options.map((el) => `${el.getAttribute('data-value')}:${el.textContent?.trim()}`).join(', ');
    throw new Error(
      `Option ${JSON.stringify(matcher)} not found in ${escapeId(selectorOrId)}. Available: [${available}]`,
    );
  }

  target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
  target.click();
  fixture.detectChanges();
}

/** Opens the dropdown, collects the rendered options, closes it with Escape, and returns them. */
export function readSearchableSelectOptions(
  fixture: ComponentFixture<unknown>,
  selectorOrId: string,
): RenderedSearchableSelectOption[] {
  const root = fixture.nativeElement as HTMLElement;
  const trigger = searchableSelectTrigger(root, selectorOrId);
  const wasOpen = trigger.getAttribute('aria-expanded') === 'true';
  if (!wasOpen) {
    trigger.click();
    fixture.detectChanges();
  }
  const panel = findPanelForTrigger(root, trigger);
  const options = Array.from(panel.querySelectorAll<HTMLElement>('[role="option"]')).map((el) => ({
    value: el.getAttribute('data-value') ?? '',
    label: (el.querySelector('.searchable-select__option-label')?.textContent ?? el.textContent ?? '').trim(),
    hint: el.querySelector('.searchable-select__option-hint')?.textContent?.trim() ?? null,
    disabled: el.getAttribute('aria-disabled') === 'true',
  }));
  if (!wasOpen) {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    fixture.detectChanges();
  }
  return options;
}
