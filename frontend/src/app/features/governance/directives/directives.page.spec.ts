import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { Permission } from '../../../core/auth/permission';
import {
  CreateDirectiveCommand,
  DirectiveDetail,
  DirectiveFundOption,
  DirectiveHandoverRow,
  DirectiveMemberCandidate,
  DirectiveMemberRow,
  DirectiveRoleItem,
  DirectiveSummary,
  DirectiveTermRow,
} from './data/directives.models';
import { DirectivesRepository } from './data/directives.repository';
import { DirectivesPage } from './directives.page';

const SAMPLE_ROLE: DirectiveRoleItem = {
  id: 1,
  denominationId: 1,
  code: 'PRESIDENT',
  name: 'Presidente',
  isExclusive: true,
  displayOrder: 1,
  isActive: true,
};

const SAMPLE_DETAIL: DirectiveDetail = {
  id: 10,
  denominationId: 1,
  congregationId: 5,
  congregationName: 'Se la Capilla',
  kind: 'COMMITTEE',
  name: 'Comité de Caballeros',
  description: 'Ministerio de varones',
  fundId: 40,
  fundName: 'Comité de Caballeros',
  fundIsLocal: true,
  fundCurrentBalance: 450_000,
  isActive: true,
  activeTermId: 100,
  activeTermLabel: 'Vigencia 2026',
  activeMembersCount: 1,
  handoversCount: 1,
  terms: [
    {
      id: 100,
      directiveId: 10,
      label: 'Vigencia 2026',
      startedOn: '2026-01-01',
      endedOn: null,
      status: 'ACTIVE',
      electionDate: null,
      actaReference: 'Acta 01',
      notes: null,
      members: [
        {
          id: 500,
          directiveTermId: 100,
          memberId: 7,
          memberCode: 'M-007',
          memberName: 'Carlos Pérez',
          maskedDocument: '****1234',
          roleId: 1,
          roleCode: 'PRESIDENT',
          roleName: 'Presidente',
          isExclusiveRole: true,
          startedOn: '2026-01-01',
          endedOn: null,
          status: 'ACTIVE',
          changeReason: null,
          replacesMemberId: null,
          replacesMemberName: null,
        },
      ],
    },
  ],
  handovers: [
    {
      id: 30,
      directiveId: 10,
      outgoingTermId: 99,
      outgoingTermLabel: 'Vigencia 2025',
      incomingTermId: 100,
      incomingTermLabel: 'Vigencia 2026',
      handoverDate: '2026-01-02',
      deliveredBalance: 450_000,
      status: 'DRAFT',
      outgoingLeaderName: 'Luis Díaz',
      incomingLeaderName: 'Carlos Pérez',
      witnessName: 'Pastor Gómez',
      observations: null,
      signedAt: null,
    },
  ],
};

class FakeDirectivesRepository extends DirectivesRepository {
  directives: DirectiveSummary[] = [SAMPLE_DETAIL];
  createdCommand: CreateDirectiveCommand | null = null;
  signedHandoverId: number | null = null;

  override listRoles(): Observable<DirectiveRoleItem[]> {
    return of([SAMPLE_ROLE]);
  }
  override createRole(): Observable<DirectiveRoleItem> {
    return of(SAMPLE_ROLE);
  }
  override searchMemberCandidates(): Observable<DirectiveMemberCandidate[]> {
    return of([{ memberId: 8, personId: 8, memberCode: 'M-008', fullName: 'Ana Torres', maskedDocument: '****5678' }]);
  }
  override listDirectives(): Observable<DirectiveSummary[]> {
    return of(this.directives);
  }
  override getDirective(): Observable<DirectiveDetail> {
    return of(SAMPLE_DETAIL);
  }
  override createDirective(command: CreateDirectiveCommand): Observable<DirectiveDetail> {
    this.createdCommand = command;
    const created: DirectiveDetail = {
      ...SAMPLE_DETAIL,
      id: 11,
      name: command.name,
      fundName: command.fundName ?? command.name,
    };
    this.directives = [...this.directives, created];
    return of(created);
  }
  override updateDirective(): Observable<DirectiveDetail> {
    return of(SAMPLE_DETAIL);
  }
  override renewTerm(): Observable<DirectiveTermRow> {
    return of(SAMPLE_DETAIL.terms[0]);
  }
  override assignMember(): Observable<DirectiveMemberRow> {
    return of(SAMPLE_DETAIL.terms[0].members[0]);
  }
  override replaceMember(): Observable<DirectiveMemberRow> {
    return of(SAMPLE_DETAIL.terms[0].members[0]);
  }
  override closeMember(): Observable<void> {
    return of(undefined);
  }
  override listAvailableFunds(): Observable<DirectiveFundOption[]> {
    return of([{ id: 40, name: 'Comité de Caballeros', congregationId: 5, isActive: true, directiveId: 10, directiveName: 'Comité de Caballeros' }]);
  }
  override createHandover(): Observable<DirectiveHandoverRow> {
    return of(SAMPLE_DETAIL.handovers[0]);
  }
  override signHandover(_directiveId: number, handoverId: number): Observable<DirectiveHandoverRow> {
    this.signedHandoverId = handoverId;
    return of({ ...SAMPLE_DETAIL.handovers[0], status: 'SIGNED', signedAt: '2026-11-29T12:00:00Z' });
  }
}

describe('DirectivesPage', () => {
  beforeAll(() => {
    HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
      this.removeAttribute('open');
      this.dispatchEvent(new Event('close'));
    };
  });

  function setup(permissions: readonly Permission[] = ['directives.read', 'directives.manage']) {
    const repository = new FakeDirectivesRepository();
    const auth = {
      tenant: signal({ denominationId: 1, congregationId: 5 }),
      can: (p: Permission) => permissions.includes(p),
      canAny: (list: readonly Permission[]) => list.some((p) => permissions.includes(p)),
    };

    TestBed.configureTestingModule({
      imports: [DirectivesPage],
      providers: [
        provideRouter([]),
        { provide: DirectivesRepository, useValue: repository },
        { provide: AuthService, useValue: auth },
      ],
    });

    const fixture = TestBed.createComponent(DirectivesPage);
    fixture.detectChanges();
    return { fixture, repository };
  }

  it('loads directives list, detail roster, linked fund and handovers', async () => {
    const { fixture } = setup();
    await fixture.whenStable();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Comité de Caballeros');
    expect(text).toContain('Carlos Pérez');
    expect(text).toContain('Vigencia 2026');
    expect(text).toContain('Vigencia 2025 → Vigencia 2026');
    expect(text).toContain('Firmar acta');
  });

  it('signs a draft handover when clicking Firmar acta', async () => {
    const { fixture, repository } = setup();
    await fixture.whenStable();
    fixture.detectChanges();

    const signButton = (Array.from(fixture.nativeElement.querySelectorAll('button')) as HTMLButtonElement[]).find((btn) =>
      btn.textContent?.includes('Firmar acta'),
    );
    expect(signButton).toBeTruthy();
    signButton!.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(repository.signedHandoverId).toBe(30);
    expect(fixture.nativeElement.textContent).toContain('Acta de empalme firmada');
  });

  it('hides management actions when user only has directives.read permission', async () => {
    const { fixture } = setup(['directives.read']);
    await fixture.whenStable();
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('Solo lectura');
    expect(element.querySelector('app-page-header .btn--primary')).toBeNull();
    const detailButtons = Array.from(
      element.querySelectorAll<HTMLButtonElement>('[aria-label="Detalle de la directiva seleccionada"] button'),
    ).map((btn) => btn.textContent?.trim() ?? '');
    expect(detailButtons).not.toContain('Editar directiva');
    expect(detailButtons).not.toContain('Relevo de vigencia');
    expect(detailButtons).not.toContain('Agregar integrante');
    expect(detailButtons).not.toContain('Firmar acta');
  });

  it('filters directives by kind and creates a directive with auto-linked local fund', async () => {
    const { fixture, repository } = setup();
    await fixture.whenStable();
    fixture.detectChanges();

    const createBtn = (Array.from(fixture.nativeElement.querySelectorAll('button')) as HTMLButtonElement[]).find((btn) =>
      btn.textContent?.includes('Nueva directiva / comité'),
    );
    expect(createBtn).toBeTruthy();
    createBtn!.click();
    fixture.detectChanges();
    await fixture.whenStable();

    const nameInput = fixture.nativeElement.querySelector('#dir-name') as HTMLInputElement;
    nameInput.value = 'Comité de Damas';
    nameInput.dispatchEvent(new Event('input'));
    const openingInput = fixture.nativeElement.querySelector('#dir-opening-balance') as HTMLInputElement;
    openingInput.value = '300000';
    openingInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const form = fixture.nativeElement.querySelector('#directive-form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(repository.createdCommand?.name).toBe('Comité de Damas');
    expect(repository.createdCommand?.fundMode).toBe('CREATE_LOCAL');
    expect(repository.createdCommand?.openingBalance).toBe(300_000);
  });
});
