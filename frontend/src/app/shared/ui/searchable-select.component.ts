import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  forwardRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { IconComponent } from './icon.component';

/** Item rendered inside `SearchableSelectComponent`. */
export interface SearchableSelectOption<T = unknown> {
  readonly value: T;
  readonly label: string;
  readonly hint?: string;
  readonly group?: string;
  readonly disabled?: boolean;
  readonly keywords?: string;
}

interface PanelCoords {
  readonly top: string | null;
  readonly bottom: string | null;
  readonly left: string;
  readonly width: string;
  readonly maxHeight: string;
}

const DEFAULT_PANEL_MAX_HEIGHT = 280;
const SEARCH_BOX_ALLOWANCE = 56;
const VIEWPORT_MARGIN = 12;
const PANEL_GAP = 4;

let nextSelectId = 0;

function normalizeSearchText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function serializeOptionValue(value: unknown): string {
  if (value === null) {
    return 'null';
  }
  if (value === undefined) {
    return '';
  }
  if (typeof value === 'object') {
    return JSON.stringify(value);
  }
  return String(value);
}

function defaultCompare<T>(a: T | null, b: T | null): boolean {
  return Object.is(a, b);
}

/**
 * Selector dinámico y con búsqueda integrada, compatible con `formControlName`, `[(ngModel)]` y
 * enlace directo `[value]`/`(valueChange)`. Reemplaza a `<select>` nativo respetando los tokens
 * del sistema de diseño, la accesibilidad ARIA (combobox/listbox) y el contexto Top Layer de `<dialog>`.
 */
@Component({
  selector: 'app-searchable-select',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => SearchableSelectComponent),
      multi: true,
    },
  ],
  host: {
    '(document:pointerdown)': 'onDocumentPointerDown($event)',
    '(document:keydown.escape)': 'onDocumentEscape($event)',
    '(window:resize)': 'updatePanelPosition()',
  },
  styleUrl: './searchable-select.component.scss',
  template: `
    <div class="searchable-select">
      <div
        #control
        class="searchable-select__control"
        [class.searchable-select__control--open]="open()"
        [class.searchable-select__control--disabled]="isDisabled()"
        [class.searchable-select__control--invalid]="invalid()"
        [class.searchable-select__control--lg]="size() === 'lg'"
      >
        <button
          #trigger
          type="button"
          class="searchable-select__trigger"
          role="combobox"
          aria-haspopup="listbox"
          [id]="resolvedId()"
          [disabled]="isDisabled()"
          [attr.aria-expanded]="open()"
          [attr.aria-controls]="open() ? listId : null"
          [attr.aria-label]="ariaLabel()"
          [attr.aria-describedby]="ariaDescribedBy()"
          [attr.aria-required]="required() ? 'true' : null"
          [attr.aria-invalid]="invalid() ? 'true' : null"
          (click)="toggle()"
          (keydown)="onTriggerKeydown($event)"
          (blur)="onTriggerBlur()"
        >
          <span
            class="searchable-select__value"
            [class.searchable-select__value--placeholder]="!displayText()"
          >
            {{ displayText() || placeholder() }}
          </span>
        </button>

        <div class="searchable-select__actions">
          @if (canClear()) {
            <button
              type="button"
              class="searchable-select__clear"
              aria-label="Limpiar selección"
              (mousedown)="preventFocusLoss($event)"
              (click)="clearSelection($event)"
            >
              <app-icon name="x" [size]="14" />
            </button>
          }
          @if (loading()) {
            <span class="searchable-select__spinner" aria-hidden="true"></span>
          } @else {
            <span
              class="searchable-select__arrow"
              [class.searchable-select__arrow--open]="open()"
              aria-hidden="true"
            >
              <app-icon name="chevron-down" [size]="16" />
            </span>
          }
        </div>
      </div>

      @if (open()) {
        <div
          #panel
          class="searchable-select__panel"
          [style.top]="panelCoords().top"
          [style.bottom]="panelCoords().bottom"
          [style.left]="panelCoords().left"
          [style.width]="panelCoords().width"
          [style.max-height]="panelCoords().maxHeight"
        >
          @if (searchable()) {
            <div class="searchable-select__search-box">
              <app-icon name="search" [size]="15" class="searchable-select__search-icon" />
              <input
                #searchInput
                type="search"
                class="searchable-select__search-input"
                autocomplete="off"
                aria-label="Buscar opción"
                [placeholder]="searchPlaceholder()"
                [value]="searchQuery()"
                [attr.aria-controls]="listId"
                [attr.aria-activedescendant]="activeOptionId()"
                (input)="onSearchInput($event)"
                (keydown)="onSearchKeydown($event)"
              />
              @if (searchQuery()) {
                <button
                  type="button"
                  class="searchable-select__search-clear"
                  aria-label="Limpiar búsqueda"
                  (mousedown)="preventFocusLoss($event)"
                  (click)="clearSearch($event)"
                >
                  <app-icon name="x" [size]="13" />
                </button>
              }
            </div>
          }

          <ul
            #listbox
            class="searchable-select__list"
            role="listbox"
            [id]="listId"
            [attr.aria-label]="ariaLabel() || placeholder()"
          >
            @if (loading() && filteredOptions().length === 0) {
              <li class="searchable-select__empty" role="presentation">{{ loadingText() }}</li>
            } @else {
              @for (option of filteredOptions(); track optionKey(option, $index); let idx = $index) {
                @if (shouldShowGroup(idx)) {
                  <li class="searchable-select__group" role="presentation">{{ option.group }}</li>
                }
                <li
                  role="option"
                  class="searchable-select__option"
                  [id]="optionDomId(idx)"
                  [attr.data-value]="serializeValue(option.value)"
                  [attr.aria-selected]="isSelected(option)"
                  [attr.aria-disabled]="option.disabled ? 'true' : null"
                  [class.is-active]="idx === safeActiveIndex()"
                  [class.is-selected]="isSelected(option)"
                  [class.is-disabled]="!!option.disabled"
                  (mousedown)="preventFocusLoss($event)"
                  (mouseenter)="activateIndex(idx, option)"
                  (click)="chooseOption(option)"
                >
                  <span class="searchable-select__option-text">
                    <span class="searchable-select__option-label">{{ option.label }}</span>
                    @if (option.hint) {
                      <span class="searchable-select__option-hint">{{ option.hint }}</span>
                    }
                  </span>
                  @if (isSelected(option)) {
                    <app-icon name="check" [size]="15" class="searchable-select__option-check" />
                  }
                </li>
              } @empty {
                <li class="searchable-select__empty" role="presentation">
                  {{ searchQuery().trim() ? 'Sin resultados para «' + searchQuery().trim() + '».' : emptyText() }}
                </li>
              }
            }
          </ul>
        </div>
      }
    </div>
  `,
})
export class SearchableSelectComponent<T = unknown> implements ControlValueAccessor {
  readonly selectId = input<string | null>(null);
  readonly options = input<readonly SearchableSelectOption<T>[]>([]);
  /** Standalone value when not bound through Reactive Forms or `ngModel`. */
  readonly value = input<T | undefined>(undefined);
  readonly placeholder = input('Selecciona una opción…');
  readonly searchPlaceholder = input('Buscar…');
  readonly emptyText = input('No hay opciones disponibles.');
  readonly loadingText = input('Cargando opciones…');
  readonly searchable = input(true);
  readonly clearable = input(false);
  readonly emptyValue = input<T>(null as T);
  readonly disabled = input(false);
  readonly required = input(false);
  readonly invalid = input(false);
  readonly loading = input(false);
  /** Skips client-side filtering so parent components can load options remotely on `(searchChange)`. */
  readonly remoteSearch = input(false);
  readonly ariaLabel = input<string | null>(null);
  readonly ariaDescribedBy = input<string | null>(null);
  /** Label shown when `currentValue()` is non-empty but absent from `options()`. */
  readonly fallbackLabel = input<string | null>(null);
  readonly size = input<'md' | 'lg'>('md');
  readonly compareWith = input<(a: T | null, b: T | null) => boolean>(defaultCompare);

  readonly valueChange = output<T>();
  readonly searchChange = output<string>();
  readonly openChange = output<boolean>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);

  private readonly control = viewChild<ElementRef<HTMLElement>>('control');
  private readonly trigger = viewChild<ElementRef<HTMLButtonElement>>('trigger');
  private readonly searchInput = viewChild<ElementRef<HTMLInputElement>>('searchInput');
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');
  private readonly listbox = viewChild<ElementRef<HTMLUListElement>>('listbox');

  private readonly instanceId = nextSelectId++;
  protected readonly listId = `app-searchable-select-list-${this.instanceId}`;
  protected readonly resolvedId = computed(
    () => this.selectId()?.trim() || `app-searchable-select-${this.instanceId}`,
  );

  private cvaActive = false;
  private readonly cvaValue = signal<T | null>(null);
  private readonly cvaDisabled = signal(false);

  protected readonly open = signal(false);
  protected readonly searchQuery = signal('');
  protected readonly activeIndex = signal(0);
  protected readonly panelCoords = signal<PanelCoords>({
    top: '0px',
    bottom: null,
    left: '0px',
    width: '240px',
    maxHeight: `${DEFAULT_PANEL_MAX_HEIGHT}px`,
  });

  protected readonly isDisabled = computed(() => this.disabled() || this.cvaDisabled());
  protected readonly currentValue = computed<T | null>(() =>
    !this.cvaActive && this.value() !== undefined ? (this.value() as T) : this.cvaValue(),
  );
  protected readonly selectedOption = computed<SearchableSelectOption<T> | null>(() => {
    const compare = this.compareWith();
    const current = this.currentValue();
    return this.options().find((opt) => compare(opt.value, current)) ?? null;
  });
  protected readonly displayText = computed<string>(() => {
    const selected = this.selectedOption();
    if (selected) {
      return selected.label;
    }
    const current = this.currentValue();
    const hasCustomValue =
      current !== null &&
      current !== undefined &&
      current !== '' &&
      !this.compareWith()(current, this.emptyValue());
    if (hasCustomValue) {
      return this.fallbackLabel()?.trim() || '';
    }
    return '';
  });
  protected readonly canClear = computed(() => {
    if (!this.clearable() || this.isDisabled()) {
      return false;
    }
    const current = this.currentValue();
    if (current === null || current === undefined || current === '') {
      return false;
    }
    return !this.compareWith()(current, this.emptyValue());
  });

  protected readonly filteredOptions = computed<readonly SearchableSelectOption<T>[]>(() => {
    const all = this.options();
    if (this.remoteSearch()) {
      return all;
    }
    const rawQuery = this.searchQuery().trim();
    if (!rawQuery) {
      return all;
    }
    const tokens = normalizeSearchText(rawQuery)
      .split(/\s+/)
      .filter((token) => token.length > 0);
    if (tokens.length === 0) {
      return all;
    }
    return all.filter((option) => {
      const haystack = normalizeSearchText(
        `${option.label} ${option.hint ?? ''} ${option.group ?? ''} ${option.keywords ?? ''}`,
      );
      return tokens.every((token) => haystack.includes(token));
    });
  });

  protected readonly safeActiveIndex = computed(() => {
    const list = this.filteredOptions();
    if (list.length === 0) {
      return -1;
    }
    const index = this.activeIndex();
    if (index >= 0 && index < list.length && !list[index].disabled) {
      return index;
    }
    return list.findIndex((option) => !option.disabled);
  });

  protected readonly activeOptionId = computed(() => {
    const index = this.safeActiveIndex();
    return index >= 0 ? this.optionDomId(index) : null;
  });

  private onChange: (value: T | null) => void = () => undefined;
  private onTouched: () => void = () => undefined;

  constructor() {
    effect((onCleanup) => {
      if (!this.open()) {
        return;
      }
      const onCaptureScroll = (event: Event) => {
        const panelEl = this.panel()?.nativeElement;
        if (panelEl && event.target instanceof Node && panelEl.contains(event.target)) {
          return;
        }
        this.updatePanelPosition();
      };
      this.document.addEventListener('scroll', onCaptureScroll, true);
      onCleanup(() => this.document.removeEventListener('scroll', onCaptureScroll, true));
    });

    this.destroyRef.onDestroy(() => {
      if (this.open()) {
        this.open.set(false);
      }
    });
  }

  writeValue(value: T | null): void {
    this.cvaActive = true;
    this.cvaValue.set(value);
  }

  registerOnChange(fn: (value: T | null) => void): void {
    this.cvaActive = true;
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.cvaActive = true;
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.cvaDisabled.set(isDisabled);
    if (isDisabled && this.open()) {
      this.close();
    }
  }

  /** Moves keyboard focus to the trigger button. */
  focus(): void {
    this.trigger()?.nativeElement.focus();
  }

  protected optionDomId(index: number): string {
    return `${this.listId}-opt-${index}`;
  }

  protected optionKey(option: SearchableSelectOption<T>, index: number): string {
    return `${index}:${serializeOptionValue(option.value)}`;
  }

  protected serializeValue(value: T): string {
    return serializeOptionValue(value);
  }

  protected isSelected(option: SearchableSelectOption<T>): boolean {
    return this.compareWith()(this.currentValue(), option.value);
  }

  protected shouldShowGroup(index: number): boolean {
    const list = this.filteredOptions();
    const currentGroup = list[index]?.group;
    if (!currentGroup) {
      return false;
    }
    return index === 0 || list[index - 1]?.group !== currentGroup;
  }

  protected toggle(): void {
    if (this.isDisabled()) {
      return;
    }
    if (this.open()) {
      this.closeAndFocus();
    } else {
      this.openPanel();
    }
  }

  protected openPanel(initialQuery = ''): void {
    if (this.isDisabled() || this.open()) {
      return;
    }
    this.searchQuery.set(initialQuery);
    this.open.set(true);
    this.openChange.emit(true);
    this.updatePanelPosition();

    if (initialQuery) {
      this.searchChange.emit(initialQuery);
    }

    const list = this.filteredOptions();
    const compare = this.compareWith();
    const current = this.currentValue();
    const selectedIdx = list.findIndex((opt) => !opt.disabled && compare(opt.value, current));
    this.activeIndex.set(selectedIdx >= 0 ? selectedIdx : list.findIndex((opt) => !opt.disabled));

    afterNextRender(
      () => {
        if (!this.open()) {
          return;
        }
        this.updatePanelPosition();
        if (this.searchable()) {
          const input = this.searchInput()?.nativeElement;
          input?.focus();
          if (initialQuery && input) {
            input.setSelectionRange(initialQuery.length, initialQuery.length);
          }
        }
        this.scrollActiveIntoView();
      },
      { injector: this.injector },
    );
  }

  protected close(): void {
    if (!this.open()) {
      return;
    }
    this.open.set(false);
    this.searchQuery.set('');
    this.openChange.emit(false);
  }

  protected closeAndFocus(): void {
    this.close();
    this.focus();
  }

  protected preventFocusLoss(event: MouseEvent): void {
    event.preventDefault();
  }

  protected onSearchInput(event: Event): void {
    const query = (event.target as HTMLInputElement).value;
    this.searchQuery.set(query);
    this.activeIndex.set(this.filteredOptions().findIndex((opt) => !opt.disabled));
    this.searchChange.emit(query);
    afterNextRender(() => this.updatePanelPosition(), { injector: this.injector });
  }

  protected clearSearch(event: Event): void {
    event.stopPropagation();
    this.searchQuery.set('');
    this.searchChange.emit('');
    this.activeIndex.set(this.filteredOptions().findIndex((opt) => !opt.disabled));
    this.searchInput()?.nativeElement.focus();
  }

  protected clearSelection(event: Event): void {
    event.stopPropagation();
    if (this.isDisabled()) {
      return;
    }
    const nextValue = this.emptyValue();
    this.commitValue(nextValue);
    this.close();
    this.focus();
  }

  protected activateIndex(index: number, option: SearchableSelectOption<T>): void {
    if (!option.disabled) {
      this.activeIndex.set(index);
    }
  }

  protected chooseOption(option: SearchableSelectOption<T>): void {
    if (option.disabled || this.isDisabled()) {
      return;
    }
    this.commitValue(option.value);
    this.closeAndFocus();
  }

  protected onTriggerKeydown(event: KeyboardEvent): void {
    if (this.isDisabled()) {
      return;
    }
    if (event.key === 'Escape' && this.open()) {
      event.preventDefault();
      event.stopPropagation();
      this.closeAndFocus();
      return;
    }
    if (event.key === 'Tab' && this.open()) {
      this.close();
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!this.open()) {
        this.openPanel();
      } else {
        this.moveActive(event.key === 'ArrowDown' ? 1 : -1);
      }
      return;
    }
    if (this.open() && (event.key === 'Home' || event.key === 'End')) {
      event.preventDefault();
      this.jumpBoundary(event.key === 'Home');
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      if (this.open()) {
        if (event.key === 'Enter' || !this.searchable()) {
          event.preventDefault();
          this.chooseActive();
        }
      } else {
        event.preventDefault();
        this.openPanel();
      }
      return;
    }
    if (
      this.searchable() &&
      !this.open() &&
      event.key.length === 1 &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey
    ) {
      event.preventDefault();
      this.openPanel(event.key);
    }
  }

  protected onSearchKeydown(event: KeyboardEvent): void {
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        this.moveActive(1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        this.moveActive(-1);
        break;
      case 'Home':
        event.preventDefault();
        this.jumpBoundary(true);
        break;
      case 'End':
        event.preventDefault();
        this.jumpBoundary(false);
        break;
      case 'Enter':
        event.preventDefault();
        this.chooseActive();
        break;
      case 'Escape':
        event.preventDefault();
        event.stopPropagation();
        this.closeAndFocus();
        break;
      case 'Tab':
        this.close();
        this.onTouched();
        break;
    }
  }

  protected onTriggerBlur(): void {
    if (!this.open()) {
      this.onTouched();
    }
  }

  protected onDocumentPointerDown(event: Event): void {
    if (!this.open()) {
      return;
    }
    if (!this.host.nativeElement.contains(event.target as Node)) {
      this.close();
      this.onTouched();
    }
  }

  protected onDocumentEscape(event: Event): void {
    if (!this.open()) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    this.closeAndFocus();
  }

  protected updatePanelPosition(): void {
    if (!this.open()) {
      return;
    }
    const controlEl = this.control()?.nativeElement;
    if (!controlEl) {
      return;
    }
    const rect = controlEl.getBoundingClientRect();
    const viewportHeight = this.document.defaultView?.innerHeight ?? 768;
    const viewportWidth = this.document.defaultView?.innerWidth ?? 1024;
    const spaceBelow = Math.max(0, viewportHeight - rect.bottom - VIEWPORT_MARGIN);
    const spaceAbove = Math.max(0, rect.top - VIEWPORT_MARGIN);
    const openUpward = spaceBelow < 220 && spaceAbove > spaceBelow;

    const availableVertical = openUpward ? spaceAbove : spaceBelow;
    const searchOffset = this.searchable() ? SEARCH_BOX_ALLOWANCE : 0;
    const cappedMaxHeight = Math.max(
      140,
      Math.min(DEFAULT_PANEL_MAX_HEIGHT + searchOffset, availableVertical || DEFAULT_PANEL_MAX_HEIGHT),
    );

    const width = Math.max(rect.width, 200);
    const maxLeft = Math.max(VIEWPORT_MARGIN, viewportWidth - width - VIEWPORT_MARGIN);
    const left = Math.min(Math.max(VIEWPORT_MARGIN, rect.left), maxLeft);

    this.panelCoords.set({
      top: openUpward ? null : `${Math.round(rect.bottom + PANEL_GAP)}px`,
      bottom: openUpward ? `${Math.round(viewportHeight - rect.top + PANEL_GAP)}px` : null,
      left: `${Math.round(left)}px`,
      width: `${Math.round(width)}px`,
      maxHeight: `${Math.round(cappedMaxHeight)}px`,
    });
  }

  private commitValue(nextValue: T): void {
    if (this.cvaActive) {
      this.cvaValue.set(nextValue);
    }
    // Sincronizar el FormControl antes de emitir `valueChange` permite que los padres lean el nuevo valor.
    this.onChange(nextValue);
    this.valueChange.emit(nextValue);
    this.onTouched();
  }

  private moveActive(delta: 1 | -1): void {
    const list = this.filteredOptions();
    if (list.length === 0) {
      return;
    }
    let cursor = this.safeActiveIndex();
    for (let step = 0; step < list.length; step += 1) {
      cursor = (cursor + delta + list.length) % list.length;
      if (!list[cursor].disabled) {
        this.activeIndex.set(cursor);
        this.scrollActiveIntoView();
        return;
      }
    }
  }

  private jumpBoundary(fromStart: boolean): void {
    const list = this.filteredOptions();
    if (list.length === 0) {
      return;
    }
    const indices = list.map((_, idx) => idx);
    const ordered = fromStart ? indices : indices.reverse();
    const target = ordered.find((idx) => !list[idx].disabled);
    if (target !== undefined) {
      this.activeIndex.set(target);
      this.scrollActiveIntoView();
    }
  }

  private chooseActive(): void {
    const index = this.safeActiveIndex();
    const option = index >= 0 ? this.filteredOptions()[index] : undefined;
    if (option && !option.disabled) {
      this.chooseOption(option);
    }
  }

  private scrollActiveIntoView(): void {
    const activeId = this.activeOptionId();
    const listEl = this.listbox()?.nativeElement;
    if (!activeId || !listEl) {
      return;
    }
    const target = listEl.querySelector<HTMLElement>(`#${CSS.escape(activeId)}`);
    target?.scrollIntoView?.({ block: 'nearest' });
  }
}
