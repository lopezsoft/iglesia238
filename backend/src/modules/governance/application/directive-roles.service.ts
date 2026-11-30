import { Inject, Injectable } from '@nestjs/common';
import { buildAuditChanges } from '../../../common/audit/audit-changes.js';
import {
  AUDIT_RECORDER,
  type AuditRecorder,
} from '../../../common/audit/audit-recorder.port.js';
import {
  ConflictDomainException,
  InvalidInputException,
} from '../../../common/errors/domain.exception.js';
import {
  TRANSACTION_RUNNER,
  type TransactionRunner,
} from '../../../common/persistence/transaction.js';
import type { TenantContext } from '../../../common/tenancy/tenant-context.js';
import { comparableText } from '../../../common/text/comparable-text.js';
import { DENOMINATION_TEMPLATE } from '../../denominations/application/denomination-template.js';
import type {
  CreateDirectiveRoleInput,
  DirectiveRoleView,
} from './governance.models.js';
import {
  GOVERNANCE_REPOSITORY,
  type GovernanceRepository,
} from './ports/governance.ports.js';

@Injectable()
export class DirectiveRolesService {
  constructor(
    @Inject(GOVERNANCE_REPOSITORY)
    private readonly governance: GovernanceRepository,
    @Inject(TRANSACTION_RUNNER)
    private readonly transactions: TransactionRunner,
    @Inject(AUDIT_RECORDER)
    private readonly audit: AuditRecorder,
  ) {}

  async list(tenant: TenantContext): Promise<DirectiveRoleView[]> {
    const scope = tenant.tenantScope();
    await this.governance.ensureDefaultRoles(
      scope.denominationId,
      DENOMINATION_TEMPLATE.directiveRoles,
    );
    return this.governance.listRoles(scope);
  }

  async create(
    tenant: TenantContext,
    input: CreateDirectiveRoleInput,
    ipAddress: string | null = null,
  ): Promise<DirectiveRoleView> {
    const scope = tenant.tenantScope();
    await this.governance.ensureDefaultRoles(
      scope.denominationId,
      DENOMINATION_TEMPLATE.directiveRoles,
    );
    const name = input.name.trim();
    if (name.length < 2 || name.length > 100) {
      throw new InvalidInputException(
        'El nombre del cargo debe tener entre 2 y 100 caracteres.',
        'INVALID_ROLE_NAME',
      );
    }
    const code = normalizeRoleCode(input.code, name);
    const existing = await this.governance.listRoles(scope);
    if (
      existing.some(
        (role) =>
          role.code === code || comparableText(role.name) === comparableText(name),
      )
    ) {
      throw new ConflictDomainException(
        'Ya existe un cargo de directiva con ese nombre o código.',
        'DIRECTIVE_ROLE_EXISTS',
      );
    }
    const maxOrder = existing.reduce(
      (max, role) => Math.max(max, role.displayOrder),
      0,
    );
    const displayOrder = input.displayOrder ?? maxOrder + 10;

    return this.transactions.run(async (transaction) => {
      const created = await this.governance.createRole(
        scope,
        {
          code,
          name,
          isExclusive: input.isExclusive,
          displayOrder,
        },
        transaction,
      );
      await this.audit.record(
        {
          action: 'DIRECTIVE_ROLE_CREATED',
          entity: 'DirectiveRole',
          entityId: created.id,
          actor: tenant,
          ipAddress,
          changes: buildAuditChanges(
            null,
            {
              code: created.code,
              name: created.name,
              isExclusive: created.isExclusive,
            },
            ['code', 'name', 'isExclusive'],
          ),
        },
        transaction,
      );
      return created;
    });
  }
}

function normalizeRoleCode(rawCode: string | null | undefined, name: string): string {
  const source = (rawCode?.trim() || name)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  if (source.length < 2) {
    throw new InvalidInputException(
      'Indica un nombre o código válido para el cargo.',
      'INVALID_ROLE_CODE',
    );
  }
  return source;
}
