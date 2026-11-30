import { Inject, Injectable } from '@nestjs/common';
import {
  MAX_MONEY_AMOUNT,
  fromCents,
  toCents,
} from '../../../common/accounting/accounting-rules.js';
import { requireCongregationScope } from '../../../common/accounting/congregation-scope.js';
import { openingBalanceLockReason } from '../../../common/accounting/opening-balance.policy.js';
import { buildAuditChanges } from '../../../common/audit/audit-changes.js';
import {
  AUDIT_RECORDER,
  type AuditRecorder,
} from '../../../common/audit/audit-recorder.port.js';
import {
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
  CreateDirectiveInput,
  DirectiveDetailView,
  DirectiveMemberCandidateView,
  DirectiveSummaryView,
  UpdateDirectiveInput,
} from './governance.models.js';
import {
  GOVERNANCE_REPOSITORY,
  type DirectiveRecord,
  type GovernanceRepository,
} from './ports/governance.ports.js';

const MIN_NAME = 3;
const MAX_NAME = 120;

@Injectable()
export class DirectivesService {
  constructor(
    @Inject(GOVERNANCE_REPOSITORY)
    private readonly governance: GovernanceRepository,
    @Inject(TRANSACTION_RUNNER)
    private readonly transactions: TransactionRunner,
    @Inject(AUDIT_RECORDER)
    private readonly audit: AuditRecorder,
    private readonly clock: Clock,
  ) {}

  list(tenant: TenantContext): Promise<DirectiveSummaryView[]> {
    const scope = tenant.tenantScope();
    return this.governance.listDirectives(scope, this.clock.today());
  }

  async getDetail(
    tenant: TenantContext,
    id: number,
  ): Promise<DirectiveDetailView> {
    const detail = await this.governance.getDirectiveDetail(
      tenant.tenantScope(),
      id,
      this.clock.today(),
    );
    if (!detail) {
      throw new NotFoundDomainException('La directiva no existe.');
    }
    return detail;
  }

  searchMemberCandidates(
    tenant: TenantContext,
    query: string,
    limit = 10,
  ): Promise<DirectiveMemberCandidateView[]> {
    const sede = requireCongregationScope(
      tenant,
      'buscar integrantes de directivas',
    );
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      return Promise.resolve([]);
    }
    const safeLimit = Math.min(Math.max(Math.trunc(limit), 1), 30);
    return this.governance.searchMemberCandidates(sede, trimmed, safeLimit);
  }

  async create(
    tenant: TenantContext,
    input: CreateDirectiveInput,
    ipAddress: string | null = null,
  ): Promise<DirectiveDetailView> {
    const sede = requireCongregationScope(tenant, 'crear directivas o comités');
    const name = normalizeDirectiveName(input.name);
    const today = this.clock.today();
    const currentYear = Number(today.slice(0, 4));
    const termStartedOn = input.termStartedOn ?? today;
    assertDate(termStartedOn, 'fecha de inicio de vigencia');
    if (input.electionDate !== null) {
      assertDate(input.electionDate, 'fecha de elección');
    }
    const opening = parseOpeningAmount(input.openingBalance);

    const createdId = await this.transactions.run(async (transaction) => {
      await this.assertUniqueDirectiveName(sede, name, null, transaction);
      const linkedFund = await this.resolveFundOnCreate(
        sede,
        tenant.userId,
        currentYear,
        name,
        input,
        opening,
        transaction,
      );

      const directive = await this.governance.createDirective(
        sede,
        {
          kind: input.kind,
          name,
          description: input.description,
          fundId: linkedFund?.id ?? null,
          isActive: input.isActive,
        },
        transaction,
      );

      const termLabel = input.termLabel?.trim() || `Vigencia ${currentYear}`;
      await this.governance.createActiveTerm(
        sede,
        directive.id,
        {
          label: termLabel,
          startedOn: termStartedOn,
          electionDate: input.electionDate,
          actaReference: input.actaReference,
          notes: null,
          createdById: tenant.userId,
        },
        transaction,
      );

      await this.audit.record(
        {
          action: 'DIRECTIVE_CREATED',
          entity: 'Directive',
          entityId: directive.id,
          actor: tenant,
          ipAddress,
          changes: buildAuditChanges(
            null,
            {
              kind: directive.kind,
              name: directive.name,
              fundId: directive.fundId,
              isActive: directive.isActive,
            },
            ['kind', 'name', 'fundId', 'isActive'],
          ),
        },
        transaction,
      );
      return directive.id;
    });

    return this.getDetail(tenant, createdId);
  }

  async update(
    tenant: TenantContext,
    id: number,
    input: UpdateDirectiveInput,
    ipAddress: string | null = null,
  ): Promise<DirectiveDetailView> {
    const sede = requireCongregationScope(tenant, 'editar directivas o comités');
    const name = normalizeDirectiveName(input.name);

    await this.transactions.run(async (transaction) => {
      const existing = await this.requireDirective(sede, id, transaction);
      await this.assertUniqueDirectiveName(sede, name, id, transaction);

      if (input.fundId !== null && input.fundId !== existing.fundId) {
        const fund = await this.governance.findVisibleFund(
          sede,
          input.fundId,
          transaction,
        );
        if (!fund) {
          throw new NotFoundDomainException('El fondo seleccionado no existe.');
        }
        if (
          fund.linkedDirectiveId !== null &&
          fund.linkedDirectiveId !== id
        ) {
          throw new ConflictDomainException(
            'El fondo seleccionado ya está vinculado a otra directiva de la sede.',
            'DIRECTIVE_FUND_ALREADY_LINKED',
          );
        }
      }

      if (
        input.syncFundName &&
        input.fundId !== null &&
        existing.fundId === input.fundId &&
        existing.fundCongregationId === sede.congregationId &&
        name !== existing.name
      ) {
        const nameTaken = await this.governance.hasVisibleFundName(
          sede,
          name,
          input.fundId,
          transaction,
        );
        if (nameTaken) {
          throw new ConflictDomainException(
            'Ya existe otro fondo con ese nombre en la sede o denominación.',
            'FUND_NAME_TAKEN',
          );
        }
        await this.governance.renameFund(sede, input.fundId, name, transaction);
      }

      const updated = await this.governance.updateDirective(
        sede,
        id,
        {
          kind: input.kind,
          name,
          description: input.description,
          fundId: input.fundId,
          isActive: input.isActive,
        },
        transaction,
      );

      await this.audit.record(
        {
          action: 'DIRECTIVE_UPDATED',
          entity: 'Directive',
          entityId: id,
          actor: tenant,
          ipAddress,
          changes: buildAuditChanges(
            {
              kind: existing.kind,
              name: existing.name,
              fundId: existing.fundId,
              isActive: existing.isActive,
            },
            {
              kind: updated.kind,
              name: updated.name,
              fundId: updated.fundId,
              isActive: updated.isActive,
            },
            ['kind', 'name', 'fundId', 'isActive'],
          ),
        },
        transaction,
      );
    });

    return this.getDetail(tenant, id);
  }

  private async resolveFundOnCreate(
    sede: TenantScope,
    userId: number,
    currentYear: number,
    directiveName: string,
    input: CreateDirectiveInput,
    opening: number | null,
    transaction: Transaction,
  ): Promise<{ id: number; name: string } | null> {
    if (input.fundMode === 'NONE') {
      return null;
    }
    if (input.fundMode === 'LINK_EXISTING') {
      if (input.fundId === null) {
        throw new InvalidInputException(
          'Selecciona el fondo contable que deseas vincular.',
          'FUND_REQUIRED',
        );
      }
      const fund = await this.governance.findVisibleFund(
        sede,
        input.fundId,
        transaction,
      );
      if (!fund) {
        throw new NotFoundDomainException('El fondo seleccionado no existe.');
      }
      if (fund.linkedDirectiveId !== null) {
        throw new ConflictDomainException(
          'Ese fondo ya está vinculado a otra directiva de la sede.',
          'DIRECTIVE_FUND_ALREADY_LINKED',
        );
      }
      return { id: fund.id, name: fund.name };
    }

    const fundName = (input.fundName?.trim() || directiveName).trim();
    if (fundName.length < MIN_NAME || fundName.length > MAX_NAME) {
      throw new InvalidInputException(
        `El nombre del fondo debe tener entre ${MIN_NAME} y ${MAX_NAME} caracteres.`,
        'INVALID_NAME',
      );
    }
    const taken = await this.governance.hasVisibleFundName(
      sede,
      fundName,
      null,
      transaction,
    );
    if (taken) {
      throw new ConflictDomainException(
        'Ya existe un fondo con ese nombre en la sede o denominación. Vincula el existente o usa otro nombre.',
        'FUND_NAME_TAKEN',
      );
    }
    if (opening !== null && opening > 0) {
      const hasClosed = await this.governance.hasClosedPeriodsInYear(
        sede,
        currentYear,
        transaction,
      );
      const lock = openingBalanceLockReason({
        congregationScoped: true,
        hasMovementsInYear: false,
        hasClosedPeriodsInYear: hasClosed,
      });
      if (lock) {
        throw new ConflictDomainException(lock.message, lock.code);
      }
    }
    return this.governance.createLocalFund(
      sede,
      {
        name: fundName,
        isActive: input.isActive,
        openingBalance: opening,
        year: currentYear,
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

  private async assertUniqueDirectiveName(
    sede: TenantScope,
    name: string,
    excludeId: number | null,
    transaction: Transaction,
  ): Promise<void> {
    const duplicate = await this.governance.findDirectiveByName(
      sede,
      name,
      excludeId,
      transaction,
    );
    if (duplicate) {
      throw new ConflictDomainException(
        'Ya existe una directiva con ese nombre en la sede.',
        'DIRECTIVE_NAME_TAKEN',
      );
    }
  }
}

function normalizeDirectiveName(raw: string): string {
  const name = raw.trim();
  if (name.length < MIN_NAME || name.length > MAX_NAME) {
    throw new InvalidInputException(
      `El nombre de la directiva debe tener entre ${MIN_NAME} y ${MAX_NAME} caracteres.`,
      'INVALID_NAME',
    );
  }
  return name;
}

function parseOpeningAmount(raw: number | null): number | null {
  if (raw === null || raw === undefined) {
    return null;
  }
  if (!Number.isFinite(raw) || raw < 0 || raw > MAX_MONEY_AMOUNT) {
    throw new InvalidInputException(
      'El saldo inicial del fondo no es válido.',
      'INVALID_AMOUNT',
    );
  }
  return fromCents(toCents(raw));
}

function assertDate(value: string, label: string): void {
  if (!isIsoDate(value)) {
    throw new InvalidInputException(
      `La ${label} no es válida.`,
      'INVALID_DATE',
    );
  }
}
