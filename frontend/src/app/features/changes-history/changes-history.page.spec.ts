import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { ChangesHistoryPage } from './changes-history.page';
import { LATEST_DOCUMENTED_RELEASE_VERSION } from './data/release-notes.generated';
import { ReleaseNotesStateService } from './data/release-notes-state.service';

async function renderPage() {
  localStorage.clear();
  TestBed.configureTestingModule({});
  const fixture = TestBed.createComponent(ChangesHistoryPage);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return {
    fixture,
    element: fixture.nativeElement as HTMLElement,
    state: TestBed.inject(ReleaseNotesStateService),
  };
}

function findButton(element: HTMLElement, text: string): HTMLButtonElement {
  const found = [...element.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
    b.textContent?.includes(text),
  );
  if (!found) {
    throw new Error(`Button containing "${text}" not found`);
  }
  return found;
}

describe('ChangesHistoryPage', () => {
  it('renders the hero card, marks latest release as seen, and expands only the latest release initially', async () => {
    const { element, state } = await renderPage();

    expect(element.textContent).toContain('Historial de cambios');
    expect(element.textContent).toContain(environment.appVersion);
    expect(element.textContent).toContain('Actual');
    expect(state.hasUnread()).toBe(false);

    const heads = element.querySelectorAll<HTMLButtonElement>('.ch-release-head');
    expect(heads.length).toBe(8);
    expect(heads[0].getAttribute('aria-expanded')).toBe('true');
    expect(heads[1].getAttribute('aria-expanded')).toBe('false');
    expect(element.querySelectorAll('.ch-release-body strong').length).toBeGreaterThan(0);
  });

  it('reveals older versions when clicking "Ver versiones anteriores"', async () => {
    const { fixture, element } = await renderPage();

    const moreBtn = findButton(element, 'Ver versiones anteriores');
    moreBtn.click();
    fixture.detectChanges();

    expect(element.querySelectorAll('.ch-release-head').length).toBeGreaterThan(8);
    expect(element.textContent).toContain('v0.0.1');
  });

  it('toggles expand all and collapse all buttons cleanly', async () => {
    const { fixture, element } = await renderPage();

    findButton(element, 'Expandir todo').click();
    fixture.detectChanges();

    const headsAfterExpand = [...element.querySelectorAll<HTMLButtonElement>('.ch-release-head')];
    expect(headsAfterExpand.every((h) => h.getAttribute('aria-expanded') === 'true')).toBe(true);

    findButton(element, 'Colapsar todo').click();
    fixture.detectChanges();
    expect(headsAfterExpand.every((h) => h.getAttribute('aria-expanded') === 'false')).toBe(true);
  });

  it('filters by category and accent-insensitive search query across all releases', async () => {
    const { fixture, element } = await renderPage();

    findButton(element, 'Correcciones').click();
    fixture.detectChanges();
    expect(element.textContent).toContain('v0.28.1');
    expect(element.textContent).not.toContain(`v${LATEST_DOCUMENTED_RELEASE_VERSION}`);

    const input = element.querySelector<HTMLInputElement>('.ch-search__input')!;
    input.value = 'cronograma';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(element.textContent).toContain('Sin cambios para el filtro actual');

    findButton(element, 'Todos').click();
    fixture.detectChanges();
    expect(element.textContent).toContain('v0.29.0');
    expect(element.textContent).toContain('Cronograma anual y planes de trabajo de directivas');
  });
});
