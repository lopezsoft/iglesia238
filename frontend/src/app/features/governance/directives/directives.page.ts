import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { firstValueFrom, of } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { userMessage } from '../../../core/errors/domain-error';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import { CustomTooltipDirective } from '../../../shared/ui/custom-tooltip.directive';
import {
  EmptyStateComponent,
  ErrorBannerComponent,
  LoadingComponent,
  ReadOnlyNoticeComponent,
} from '../../../shared/ui/feedback.components';
import { IconComponent } from '../../../shared/ui/icon.component';
import { MiniStatComponent } from '../../../shared/ui/mini-stat.component';
import { PageHeaderComponent } from '../../../shared/ui/page-header.component';
import { SectionPanelComponent } from '../../../shared/ui/section-panel.component';
import { StatusBadgeComponent } from '../../../shared/ui/status-badge.component';
import { CloseDirectiveMemberDialogComponent } from './components/close-directive-member-dialog.component';
import { DirectiveFormDialogComponent } from './components/directive-form-dialog.component';
import { DirectiveMemberDialogComponent } from './components/directive-member-dialog.component';
import { DirectiveRolesDialogComponent } from './components/directive-roles-dialog.component';
import { RenewDirectiveTermDialogComponent } from './components/renew-directive-term-dialog.component';
import { ReplaceDirectiveMemberDialogComponent } from './components/replace-directive-member-dialog.component';
import {
  DIRECTIVE_KIND_LABELS,
  DIRECTIVE_MEMBER_STATUS_LABELS,
  DirectiveDetail,
  DirectiveKind,
  DirectiveMemberRow,
  DirectiveMemberStatus,
  DirectiveTermRow,
} from './data/directives.models';
import { DirectivesRepository } from './data/directives.repository';

type KindFilter = 'ALL' | DirectiveKind;

/** Directives, local boards and committees with term lifecycle, member changes and linked local funds. */
@Component({
  selector: 'app-directives-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CloseDirectiveMemberDialogComponent,
    CustomTooltipDirective,
    DirectiveFormDialogComponent,
    DirectiveMemberDialogComponent,
    DirectiveRolesDialogComponent,
    EmptyStateComponent,
    ErrorBannerComponent,
    IconComponent,
    LoadingComponent,
    MiniStatComponent,
    MoneyPipe,
    PageHeaderComponent,
    ReadOnlyNoticeComponent,
    RenewDirectiveTermDialogComponent,
    ReplaceDirectiveMemberDialogComponent,
    RouterLink,
    SectionPanelComponent,
    StatusBadgeComponent,
  ],
  templateUrl: './directives.page.html',
  styleUrl: './directives.page.scss',
})
export class DirectivesPage {
  private readonly repository = inject(DirectivesRepository);
  private readonly auth = inject(AuthService);

  protected readonly canManage = computed(() => this.auth.can('directives.manage'));
  protected readonly congregationScoped = computed(() => this.auth.tenant().congregationId !== null);
  private readonly scopeKey = computed(
    () => `${this.auth.tenant().denominationId ?? ''}:${this.auth.tenant().congregationId ?? ''}`,
  );

  protected readonly kindFilter = signal<KindFilter>('ALL');
  protected readonly selectedDirectiveId = signal<number | null>(null);
  protected readonly flash = signal<string | null>(null);
  protected readonly actionError = signal<string | null>(null);
  protected readonly signingHandoverId = signal<number | null>(null);

  protected readonly directiveDialogOpen = signal(false);
  protected readonly editingDirective = signal<DirectiveDetail | null>(null);
  protected readonly rolesDialogOpen = signal(false);
  protected readonly memberDialogOpen = signal(false);
  protected readonly memberTargetTermId = signal<number | null>(null);
  protected readonly replaceDialogOpen = signal(false);
  protected readonly closeDialogOpen = signal(false);
  protected readonly renewDialogOpen = signal(false);
  protected readonly memberTargetAssignment = signal<DirectiveMemberRow | null>(null);

  protected readonly kindFilters: readonly { id: KindFilter; label: string }[] = [
    { id: 'ALL', label: 'Todas' },
    { id: 'LOCAL_BOARD', label: 'Juntas locales' },
    { id: 'COMMITTEE', label: 'Comités' },
    { id: 'MINISTRY', label: 'Ministerios' },
  ];

  protected readonly directives = rxResource({
    params: () => this.scopeKey(),
    stream: () => this.repository.listDirectives(),
  });

  protected readonly roles = rxResource({
    params: () => this.scopeKey(),
    stream: () => this.repository.listRoles(),
  });

  protected readonly funds = rxResource({
    params: () => this.scopeKey(),
    stream: () => this.repository.listAvailableFunds(),
  });

  protected readonly detail = rxResource({
    params: () => {
      const id = this.selectedDirectiveId();
      return id ? { id, scope: this.scopeKey() } : null;
    },
    stream: ({ params }) => (params ? this.repository.getDirective(params.id) : of(null)),
  });

  protected readonly directivesData = computed(() => (this.directives.hasValue() ? this.directives.value() : null));
  protected readonly rolesData = computed(() => (this.roles.hasValue() ? this.roles.value() : null));
  protected readonly fundsData = computed(() => (this.funds.hasValue() ? this.funds.value() : null));
  protected readonly selectedDetail = computed(() => (this.detail.hasValue() ? this.detail.value() : null));

  protected readonly filteredDirectives = computed(() => {
    const all = this.directivesData() ?? [];
    const filter = this.kindFilter();
    return filter === 'ALL' ? all : all.filter((item) => item.kind === filter);
  });

  protected readonly kpis = computed(() => {
    const all = this.directivesData() ?? [];
    return {
      totalDirectives: all.length,
      activeDirectives: all.filter((item) => item.isActive).length,
      activeMembers: all.reduce((sum, item) => sum + item.activeMembersCount, 0),
      linkedFunds: all.filter((item) => item.fundId !== null).length,
      combinedBalance: all.reduce((sum, item) => sum + (item.fundCurrentBalance ?? 0), 0),
      totalHandovers: all.reduce((sum, item) => sum + item.handoversCount, 0),
    };
  });

  protected readonly activeTerm = computed<DirectiveTermRow | null>(() => {
    const terms = this.selectedDetail()?.terms ?? [];
    return terms.find((term) => term.status === 'ACTIVE') ?? terms[0] ?? null;
  });

  protected readonly closedTerms = computed<readonly DirectiveTermRow[]>(() =>
    (this.selectedDetail()?.terms ?? []).filter((term) => term.status === 'CLOSED'),
  );

  protected readonly historicalMembers = computed<readonly DirectiveMemberRow[]>(() => {
    const terms = this.selectedDetail()?.terms ?? [];
    const currentId = this.activeTerm()?.id ?? null;
    return terms.flatMap((term) =>
      term.members.filter(
        (member) =>
          term.id !== currentId || (member.status !== 'ACTIVE' && member.status !== 'INTERIM'),
      ),
    );
  });

  constructor() {
    effect(() => {
      const list = this.filteredDirectives();
      const currentId = this.selectedDirectiveId();
      if (list.length === 0) {
        this.selectedDirectiveId.set(null);
        return;
      }
      if (!currentId || !list.some((item) => item.id === currentId)) {
        this.selectedDirectiveId.set(list[0].id);
      }
    });
  }

  protected kindLabel(kind: DirectiveKind): string {
    return DIRECTIVE_KIND_LABELS[kind];
  }

  protected memberStatusLabel(status: DirectiveMemberStatus): string {
    return DIRECTIVE_MEMBER_STATUS_LABELS[status];
  }

  protected activeTermMembers(term: DirectiveTermRow): readonly DirectiveMemberRow[] {
    return term.members.filter((m) => m.status === 'ACTIVE' || m.status === 'INTERIM');
  }

  protected selectDirective(id: number): void {
    this.actionError.set(null);
    this.selectedDirectiveId.set(id);
  }

  protected openCreateDirective(): void {
    this.actionError.set(null);
    this.editingDirective.set(null);
    this.directiveDialogOpen.set(true);
  }

  protected openEditDirective(detail: DirectiveDetail): void {
    this.actionError.set(null);
    this.editingDirective.set(detail);
    this.directiveDialogOpen.set(true);
  }

  protected openAddMember(termId: number): void {
    this.actionError.set(null);
    this.memberTargetTermId.set(termId);
    this.memberDialogOpen.set(true);
  }

  protected openReplaceMember(member: DirectiveMemberRow): void {
    this.actionError.set(null);
    this.memberTargetAssignment.set(member);
    this.replaceDialogOpen.set(true);
  }

  protected openCloseMember(member: DirectiveMemberRow): void {
    this.actionError.set(null);
    this.memberTargetAssignment.set(member);
    this.closeDialogOpen.set(true);
  }

  protected onDirectiveSaved(saved: DirectiveDetail): void {
    this.flash.set(
      this.editingDirective()
        ? `Directiva «${saved.name}» actualizada.`
        : `Directiva «${saved.name}» creada${saved.fundName ? ` con fondo «${saved.fundName}»` : ''}.`,
    );
    this.directives.reload();
    this.funds.reload();
    this.selectedDirectiveId.set(saved.id);
    this.detail.reload();
  }

  protected onLifecycleChanged(message: string): void {
    this.flash.set(message);
    this.directives.reload();
    this.detail.reload();
  }

  protected onRoleCreated(): void {
    this.flash.set('Cargo de directiva agregado.');
    this.roles.reload();
  }

  protected async signHandover(directiveId: number, handoverId: number): Promise<void> {
    this.actionError.set(null);
    this.signingHandoverId.set(handoverId);
    try {
      await firstValueFrom(this.repository.signHandover(directiveId, handoverId));
      this.flash.set('Acta de empalme firmada y bloqueada.');
      this.directives.reload();
      this.detail.reload();
    } catch (err) {
      this.actionError.set(userMessage(err));
    } finally {
      this.signingHandoverId.set(null);
    }
  }
}
