import { Inject, Injectable } from '@nestjs/common';
import { requireCongregationScope } from '../../../common/accounting/congregation-scope.js';
import {
  fromCents,
  toCents,
} from '../../../common/accounting/accounting-rules.js';
import {
  AUDIT_RECORDER,
  type AuditRecorder,
} from '../../../common/audit/audit-recorder.port.js';
import {
  BusinessRuleException,
  ConflictDomainException,
  InvalidInputException,
  NotFoundDomainException,
} from '../../../common/errors/domain.exception.js';
import { isIsoDate } from '../../../common/mappers/value-mappers.js';
import {
  TRANSACTION_RUNNER,
  type Transaction,
  type TransactionRunner,
} from '../../../common/persistence/transaction.js';
import type { TenantContext } from '../../../common/tenancy/tenant-context.js';
import type { TenantScope } from '../../../common/tenancy/tenant-scope.js';
import { Clock } from '../../../common/time/bogota-time.js';
import type {
  AssignDirectiveMemberInput,
  CloseDirectiveMemberInput,
  CreateDirectiveHandoverInput,
  DirectiveHandoverView,
  DirectiveMemberView,
  DirectiveTermView,
  RenewDirectiveTermInput,
  ReplaceDirectiveMemberInput,
} from './governance.models.js';
import {
  GOVERNANCE_REPOSITORY,
  type DirectiveMemberRecord,
  type DirectiveRecord,
  type GovernanceRepository,
} from './ports/governance.ports.js';

@Injectable()
export class DirectiveLifecycleService {
  constructor(
    @Inject(GOVERNANCE_REPOSITORY)
    private readonly governance: GovernanceRepository,
    @Inject(TRANSACTION_RUNNER)
    private readonly transactions: TransactionRunner,
    @Inject(AUDIT_RECORDER)
    private readonly audit: AuditRecorder,
    private readonly clock: Clock,
  ) {}

  async assignMember(
    tenant: TenantContext,
    directiveId: number,
    termId: number,
    input: AssignDirectiveMemberInput,
    ipAddress: string | null = null,
  ): Promise<DirectiveMemberView> {
    const sede = requireCongregationScope(tenant, 'asignar integrantes');
    assertIso(input.startedOn, 'fecha de inicio');

    return this.transactions.run(async (transaction) => {
      await this.requireDirective(sede, directiveId, transaction);
      const term = await this.governance.findTerm(
        sede,
        directiveId,
        termId,
        transaction,
      );
      if (!term) {
        throw new NotFoundDomainException('La vigencia no existe.');
      }
      if (term.status === 'CLOSED') {
        throw new ConflictDomainException(
          'La vigencia ya está cerrada y no admite nuevos integrantes.',
          'TERM_CLOSED',
        );
      }
      if (input.startedOn < term.startedOn) {
        throw new BusinessRuleException(
          'La fecha de ingreso del integrante no puede ser anterior al inicio de la vigencia.',
          'MEMBER_DATE_BEFORE_TERM',
        );
      }
      const created = await this.insertMemberAssignment(
        sede,
        termId,
        input,
        null,
        tenant.userId,
        transaction,
      );
      await this.audit.record(
        {
          action: 'DIRECTIVE_MEMBER_ASSIGNED',
          entity: 'DirectiveMember',
          entityId: created.id,
          actor: tenant,
          ipAddress,
          changes: {
            directiveId: { from: null, to: directiveId },
            memberId: { from: null, to: created.memberId },
            roleId: { from: null, to: created.roleId },
          },
        },
        transaction,
      );
      return created;
    });
  }

  async replaceMember(
    tenant: TenantContext,
    directiveId: number,
    assignmentId: number,
    input: ReplaceDirectiveMemberInput,
    ipAddress: string | null = null,
  ): Promise<DirectiveMemberView> {
    const sede = requireCongregationScope(tenant, 'reemplazar integrantes');
    assertIso(input.endedOn, 'fecha de retiro');
    assertIso(input.startedOn, 'fecha de ingreso del reemplazo');
    const reason = normalizeReason(input.changeReason);

    return this.transactions.run(async (transaction) => {
      await this.requireDirective(sede, directiveId, transaction);
      const outgoing = await this.requireActiveAssignment(
        sede,
        directiveId,
        assignmentId,
        transaction,
      );
      if (outgoing.memberId === input.incomingMemberId) {
        throw new BusinessRuleException(
          'El integrante de reemplazo debe ser una persona distinta al titular saliente.',
          'SAME_MEMBER_REPLACEMENT',
        );
      }
      if (input.endedOn < outgoing.startedOn) {
        throw new BusinessRuleException(
          'La fecha de retiro no puede ser anterior a la fecha de inicio del titular saliente.',
          'INVALID_DATE_RANGE',
        );
      }
      if (input.startedOn < outgoing.startedOn) {
        throw new BusinessRuleException(
          'La fecha de ingreso del reemplazo no puede ser anterior al inicio de funciones.',
          'INVALID_DATE_RANGE',
        );
      }

      await this.governance.closeMemberAssignment(
        sede,
        outgoing.id,
        {
          status: input.outgoingStatus,
          endedOn: input.endedOn,
          changeReason: reason,
          closedById: tenant.userId,
        },
        transaction,
      );

      const replacement = await this.insertMemberAssignment(
        sede,
        outgoing.directiveTermId,
        {
          memberId: input.incomingMemberId,
          roleId: outgoing.roleId,
          startedOn: input.startedOn,
          status: input.incomingStatus,
          changeReason: reason,
        },
        outgoing.id,
        tenant.userId,
        transaction,
      );

      await this.audit.record(
        {
          action: 'DIRECTIVE_MEMBER_REPLACED',
          entity: 'DirectiveMember',
          entityId: replacement.id,
          actor: tenant,
          ipAddress,
          changes: {
            replacesMemberId: { from: null, to: outgoing.id },
            memberId: { from: outgoing.memberId, to: replacement.memberId },
            roleId: { from: outgoing.roleId, to: replacement.roleId },
          },
        },
        transaction,
      );
      return replacement;
    });
  }

  async closeMember(
    tenant: TenantContext,
    directiveId: number,
    assignmentId: number,
    input: CloseDirectiveMemberInput,
    ipAddress: string | null = null,
  ): Promise<void> {
    const sede = requireCongregationScope(tenant, 'retirar integrantes');
    assertIso(input.endedOn, 'fecha de retiro');
    const reason = normalizeReason(input.changeReason);

    await this.transactions.run(async (transaction) => {
      await this.requireDirective(sede, directiveId, transaction);
      const existing = await this.requireActiveAssignment(
        sede,
        directiveId,
        assignmentId,
        transaction,
      );
      if (input.endedOn < existing.startedOn) {
        throw new BusinessRuleException(
          'La fecha de retiro no puede ser anterior a la fecha de ingreso del integrante.',
          'INVALID_DATE_RANGE',
        );
      }
      await this.governance.closeMemberAssignment(
        sede,
        existing.id,
        {
          status: input.status,
          endedOn: input.endedOn,
          changeReason: reason,
          closedById: tenant.userId,
        },
        transaction,
      );
      await this.audit.record(
        {
          action: 'DIRECTIVE_MEMBER_CLOSED',
          entity: 'DirectiveMember',
          entityId: existing.id,
          actor: tenant,
          ipAddress,
          changes: {
            status: { from: existing.status, to: input.status },
          },
        },
        transaction,
      );
    });
  }

  async renewTerm(
    tenant: TenantContext,
    directiveId: number,
    input: RenewDirectiveTermInput,
    ipAddress: string | null = null,
  ): Promise<DirectiveTermView> {
    const sede = requireCongregationScope(
      tenant,
      'renovar vigencia de directiva',
    );
    const label = input.label.trim();
    if (label.length < 3 || label.length > 100) {
      throw new InvalidInputException(
        'La etiqueta de la nueva vigencia debe tener entre 3 y 100 caracteres.',
        'INVALID_TERM_LABEL',
      );
    }
    assertIso(input.startedOn, 'fecha de inicio de la nueva vigencia');
    if (input.previousEndedOn !== null) {
      assertIso(input.previousEndedOn, 'fecha de cierre de la vigencia anterior');
    }
    if (input.electionDate !== null) {
      assertIso(input.electionDate, 'fecha de elección');
    }

    return this.transactions.run(async (transaction) => {
      const directive = await this.requireDirective(
        sede,
        directiveId,
        transaction,
      );
      const current = await this.governance.findActiveTerm(
        sede,
        directiveId,
        transaction,
      );
      const closingDate = input.previousEndedOn ?? input.startedOn;

      if (current) {
        if (closingDate < current.startedOn) {
          throw new BusinessRuleException(
            'La fecha de cierre no puede ser anterior al inicio de la vigencia saliente.',
            'INVALID_DATE_RANGE',
          );
        }
        const activeMembers = await this.governance.listActiveAssignments(
          sede,
          current.id,
          transaction,
        );
        for (const member of activeMembers) {
          await this.governance.closeMemberAssignment(
            sede,
            member.id,
            {
              status: 'TERM_ENDED',
              endedOn: closingDate < member.startedOn ? member.startedOn : closingDate,
              changeReason: `Cierre de vigencia (${current.label})`,
              closedById: tenant.userId,
            },
            transaction,
          );
        }
        await this.governance.closeTerm(
          sede,
          current.id,
          closingDate,
          tenant.userId,
          transaction,
        );
      }

      const nextTerm = await this.governance.createActiveTerm(
        sede,
        directiveId,
        {
          label,
          startedOn: input.startedOn,
          electionDate: input.electionDate,
          actaReference: input.actaReference,
          notes: input.notes,
          createdById: tenant.userId,
        },
        transaction,
      );

      const assigned: DirectiveMemberView[] = [];
      for (const candidate of input.members) {
        const created = await this.insertMemberAssignment(
          sede,
          nextTerm.id,
          candidate,
          null,
          tenant.userId,
          transaction,
        );
        assigned.push(created);
      }

      if (input.createHandover) {
        const balance =
          directive.fundId === null
            ? 0
            : await this.governance.computeFundBalance(
                sede,
                directive.fundId,
                input.startedOn,
                transaction,
              );
        await this.governance.createHandover(
          sede,
          directiveId,
          {
            outgoingTermId: current?.id ?? null,
            incomingTermId: nextTerm.id,
            handoverDate: input.startedOn,
            deliveredBalance: balance,
            outgoingLeaderName: input.outgoingLeaderName,
            incomingLeaderName: input.incomingLeaderName,
            witnessName: input.witnessName,
            observations: input.observations,
            createdById: tenant.userId,
          },
          transaction,
        );
      }

      await this.audit.record(
        {
          action: 'DIRECTIVE_TERM_RENEWED',
          entity: 'DirectiveTerm',
          entityId: nextTerm.id,
          actor: tenant,
          ipAddress,
          changes: {
            directiveId: { from: null, to: directiveId },
            outgoingTermId: { from: current?.id ?? null, to: nextTerm.id },
            membersCount: { from: null, to: assigned.length },
          },
        },
        transaction,
      );

      return { ...nextTerm, members: assigned };
    });
  }

  listHandovers(
    tenant: TenantContext,
    directiveId: number,
  ): Promise<DirectiveHandoverView[]> {
    return this.governance.listHandovers(tenant.tenantScope(), directiveId);
  }

  async createHandover(
    tenant: TenantContext,
    directiveId: number,
    input: CreateDirectiveHandoverInput,
    ipAddress: string | null = null,
  ): Promise<DirectiveHandoverView> {
    const sede = requireCongregationScope(tenant, 'registrar acta de empalme');
    assertIso(input.handoverDate, 'fecha de entrega');

    return this.transactions.run(async (transaction) => {
      const directive = await this.requireDirective(
        sede,
        directiveId,
        transaction,
      );
      const incoming = await this.governance.findTerm(
        sede,
        directiveId,
        input.incomingTermId,
        transaction,
      );
      if (!incoming) {
        throw new NotFoundDomainException('La vigencia entrante no existe.');
      }
      if (input.outgoingTermId !== null) {
        if (input.outgoingTermId === input.incomingTermId) {
          throw new BusinessRuleException(
            'La vigencia saliente y la entrante deben ser distintas.',
            'SAME_TERM_HANDOVER',
          );
        }
        const outgoing = await this.governance.findTerm(
          sede,
          directiveId,
          input.outgoingTermId,
          transaction,
        );
        if (!outgoing) {
          throw new NotFoundDomainException('La vigencia saliente no existe.');
        }
      }

      const deliveredBalance =
        input.deliveredBalance !== null && input.deliveredBalance !== undefined
          ? fromCents(toCents(input.deliveredBalance))
          : directive.fundId === null
            ? 0
            : await this.governance.computeFundBalance(
                sede,
                directive.fundId,
                input.handoverDate,
                transaction,
              );

      const created = await this.governance.createHandover(
        sede,
        directiveId,
        {
          ...input,
          deliveredBalance,
          createdById: tenant.userId,
        },
        transaction,
      );

      await this.audit.record(
        {
          action: 'DIRECTIVE_HANDOVER_CREATED',
          entity: 'DirectiveHandover',
          entityId: created.id,
          actor: tenant,
          ipAddress,
          changes: {
            directiveId: { from: null, to: directiveId },
            deliveredBalance: { from: null, to: deliveredBalance },
          },
        },
        transaction,
      );
      return created;
    });
  }

  async signHandover(
    tenant: TenantContext,
    directiveId: number,
    handoverId: number,
    ipAddress: string | null = null,
  ): Promise<DirectiveHandoverView> {
    const sede = requireCongregationScope(tenant, 'firmar acta de empalme');

    return this.transactions.run(async (transaction) => {
      await this.requireDirective(sede, directiveId, transaction);
      const handover = await this.governance.findHandover(
        sede,
        directiveId,
        handoverId,
        transaction,
      );
      if (!handover) {
        throw new NotFoundDomainException('El acta de empalme no existe.');
      }
      if (handover.status === 'SIGNED') {
        throw new ConflictDomainException(
          'El acta de empalme ya fue firmada.',
          'HANDOVER_ALREADY_SIGNED',
        );
      }
      const signed = await this.governance.signHandover(
        sede,
        handover.id,
        this.clock.now(),
        transaction,
      );
      await this.audit.record(
        {
          action: 'DIRECTIVE_HANDOVER_SIGNED',
          entity: 'DirectiveHandover',
          entityId: signed.id,
          actor: tenant,
          ipAddress,
          changes: { status: { from: 'DRAFT', to: 'SIGNED' } },
        },
        transaction,
      );
      return signed;
    });
  }

  private async insertMemberAssignment(
    sede: TenantScope,
    termId: number,
    input: AssignDirectiveMemberInput,
    replacesMemberId: number | null,
    userId: number,
    transaction: Transaction,
  ): Promise<DirectiveMemberView> {
    const [member, role, activeAssignments] = await Promise.all([
      this.governance.findActiveMember(sede, input.memberId, transaction),
      this.governance.findRole(sede, input.roleId, transaction),
      this.governance.listActiveAssignments(sede, termId, transaction),
    ]);
    if (!member) {
      throw new NotFoundDomainException(
        'El miembro no existe o no está activo en esta sede.',
      );
    }
    if (!role || !role.isActive) {
      throw new NotFoundDomainException(
        'El cargo seleccionado no existe o está inactivo.',
      );
    }
    if (
      activeAssignments.some(
        (item) => item.memberId === input.memberId && item.roleId === role.id,
      )
    ) {
      throw new ConflictDomainException(
        'El miembro ya desempeña ese cargo en la vigencia actual.',
        'DUPLICATE_DIRECTIVE_MEMBER',
      );
    }
    if (
      role.isExclusive &&
      activeAssignments.some((item) => item.roleId === role.id)
    ) {
      throw new ConflictDomainException(
        `El cargo exclusivo «${role.name}» ya está ocupado en esta vigencia. Usa «Reemplazar» si vas a realizar un cambio.`,
        'EXCLUSIVE_ROLE_OCCUPIED',
      );
    }
    return this.governance.createMemberAssignment(
      sede,
      {
        directiveTermId: termId,
        memberId: input.memberId,
        roleId: role.id,
        startedOn: input.startedOn,
        status: input.status,
        changeReason: input.changeReason,
        replacesMemberId,
        exclusiveRoleKey: role.isExclusive ? role.id : null,
        createdById: userId,
      },
      transaction,
    );
  }

  private async requireDirective(
    sede: TenantScope,
    id: number,
    transaction: Transaction,
  ): Promise<DirectiveRecord> {
    const found = await this.governance.findDirective(sede, id, transaction);
    if (!found) {
      throw new NotFoundDomainException('La directiva no existe.');
    }
    return found;
  }

  private async requireActiveAssignment(
    sede: TenantScope,
    directiveId: number,
    assignmentId: number,
    transaction: Transaction,
  ): Promise<DirectiveMemberRecord> {
    const found = await this.governance.findMemberAssignment(
      sede,
      directiveId,
      assignmentId,
      transaction,
    );
    if (!found) {
      throw new NotFoundDomainException(
        'La asignación del integrante no existe.',
      );
    }
    if (found.status !== 'ACTIVE' && found.status !== 'INTERIM') {
      throw new ConflictDomainException(
        'Ese integrante ya fue cerrado o relevado anteriormente.',
        'DIRECTIVE_MEMBER_NOT_ACTIVE',
      );
    }
    return found;
  }
}

function assertIso(value: string, label: string): void {
  if (!isIsoDate(value)) {
    throw new InvalidInputException(
      `La ${label} no es válida.`,
      'INVALID_DATE',
    );
  }
}

function normalizeReason(raw: string): string {
  const reason = raw.trim();
  if (reason.length < 3 || reason.length > 255) {
    throw new InvalidInputException(
      'Indica un motivo de entre 3 y 255 caracteres.',
      'INVALID_CHANGE_REASON',
    );
  }
  return reason;
}
