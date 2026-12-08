import { Inject, Injectable } from '@nestjs/common';
import { requireCongregationScope } from '../../../../common/accounting/congregation-scope.js';
import { buildAuditChanges } from '../../../../common/audit/audit-changes.js';
import {
  AUDIT_RECORDER,
  type AuditRecorder,
} from '../../../../common/audit/audit-recorder.port.js';
import {
  ConflictDomainException,
  InvalidInputException,
  NotFoundDomainException,
} from '../../../../common/errors/domain.exception.js';
import {
  TRANSACTION_RUNNER,
  type Transaction,
  type TransactionRunner,
} from '../../../../common/persistence/transaction.js';
import type { TenantContext } from '../../../../common/tenancy/tenant-context.js';
import type { TenantScope } from '../../../../common/tenancy/tenant-scope.js';
import {
  collapseSpaces,
  comparableText,
} from '../../../../common/text/comparable-text.js';
import {
  SPACE_COLOR_TOKENS,
  type CongregationSpaceData,
} from '../../domain/planning.models.js';
import {
  PLANNING_READER,
  PLANNING_WRITER,
  type PlanningReader,
  type PlanningWriter,
} from '../ports/planning.repository.port.js';
import { isPrismaUniqueViolation } from './planning-helpers.js';

export interface SaveSpaceCommand {
  readonly name: string;
  readonly capacity?: number | null;
  readonly colorToken?: string;
  readonly isExclusive?: boolean;
  readonly isActive?: boolean;
}

function assertValidSpaceColor(token: string | undefined): string {
  const chosen = token ?? 'slate';
  if (!(SPACE_COLOR_TOKENS as readonly string[]).includes(chosen)) {
    throw new InvalidInputException(
      'El token de color del espacio no es válido.',
      'INVALID_COLOR_TOKEN',
    );
  }
  return chosen;
}

@Injectable()
export class ManageSpacesUseCases {
  constructor(
    @Inject(PLANNING_READER) private readonly reader: PlanningReader,
    @Inject(PLANNING_WRITER) private readonly writer: PlanningWriter,
    @Inject(TRANSACTION_RUNNER)
    private readonly transactions: TransactionRunner,
    @Inject(AUDIT_RECORDER) private readonly audit: AuditRecorder,
  ) {}

  async list(tenant: TenantContext): Promise<CongregationSpaceData[]> {
    const scope = requireCongregationScope(
      tenant,
      'consultar los espacios físicos de la sede',
    );
    return this.reader.listSpaces(scope);
  }

  /** Seeds a default «Templo Principal» space when a sede configures planning for the first time. */
  async ensureDefaultSpaceIfEmpty(
    scope: TenantScope,
    actorUserId: number | null,
    ipAddress: string | null,
    tx: Transaction,
  ): Promise<CongregationSpaceData | null> {
    const existing = await this.reader.listSpaces(scope, tx);
    if (existing.length > 0) {
      return null;
    }
    const created = await this.writer.createSpace(
      scope,
      {
        name: 'Templo Principal',
        capacity: null,
        colorToken: 'blue',
        isExclusive: true,
        isActive: true,
      },
      tx,
    );
    await this.audit.record(
      {
        action: 'SPACE_CREATED',
        entity: 'CongregationSpace',
        entityId: created.id,
        actor: {
          userId: actorUserId,
          denominationId: scope.denominationId,
          congregationId: scope.congregationId,
        },
        changes: buildAuditChanges(
          null,
          {
            capacity: created.capacity,
            isExclusive: created.isExclusive,
            isActive: created.isActive,
          },
          ['capacity', 'isExclusive', 'isActive'],
        ),
        ipAddress,
      },
      tx,
    );
    return created;
  }

  async create(
    tenant: TenantContext,
    command: SaveSpaceCommand,
    ipAddress: string | null,
  ): Promise<CongregationSpaceData> {
    const scope = requireCongregationScope(
      tenant,
      'crear espacios físicos de la sede',
    );
    const name = collapseSpaces(command.name);
    if (!name) {
      throw new InvalidInputException('El nombre del espacio es obligatorio.');
    }
    const colorToken = assertValidSpaceColor(command.colorToken);

    try {
      return await this.transactions.run(async (tx) => {
        const all = await this.reader.listSpaces(scope, tx);
        const dup = all.find(
          (item) => comparableText(item.name) === comparableText(name),
        );
        if (dup) {
          throw new ConflictDomainException(
            `Ya existe un espacio físico llamado «${dup.name}» en la sede.`,
            'DUPLICATE_SPACE',
          );
        }

        const created = await this.writer.createSpace(
          scope,
          {
            name,
            capacity: command.capacity ?? null,
            colorToken,
            isExclusive: command.isExclusive ?? true,
            isActive: command.isActive ?? true,
          },
          tx,
        );

        await this.audit.record(
          {
            action: 'SPACE_CREATED',
            entity: 'CongregationSpace',
            entityId: created.id,
            actor: tenant,
            changes: buildAuditChanges(
              null,
              {
                capacity: created.capacity,
                isExclusive: created.isExclusive,
                isActive: created.isActive,
              },
              ['capacity', 'isExclusive', 'isActive'],
            ),
            ipAddress,
          },
          tx,
        );
        return created;
      });
    } catch (error) {
      if (isPrismaUniqueViolation(error)) {
        throw new ConflictDomainException(
          'Ya existe un espacio físico con ese nombre en la sede.',
          'DUPLICATE_SPACE',
        );
      }
      throw error;
    }
  }

  async update(
    tenant: TenantContext,
    spaceId: number,
    command: Partial<SaveSpaceCommand>,
    ipAddress: string | null,
  ): Promise<CongregationSpaceData> {
    const scope = requireCongregationScope(
      tenant,
      'editar un espacio físico de la sede',
    );
    const nextName =
      command.name !== undefined ? collapseSpaces(command.name) : undefined;
    if (nextName !== undefined && !nextName) {
      throw new InvalidInputException('El nombre del espacio es obligatorio.');
    }
    const colorToken =
      command.colorToken !== undefined
        ? assertValidSpaceColor(command.colorToken)
        : undefined;

    try {
      return await this.transactions.run(async (tx) => {
        const current = await this.reader.findSpaceById(scope, spaceId, tx);
        if (!current) {
          throw new NotFoundDomainException(
            'El espacio físico no existe en esta sede.',
          );
        }
        if (nextName !== undefined) {
          const all = await this.reader.listSpaces(scope, tx);
          const dup = all.find(
            (item) =>
              item.id !== spaceId &&
              comparableText(item.name) === comparableText(nextName),
          );
          if (dup) {
            throw new ConflictDomainException(
              `Ya existe un espacio físico llamado «${dup.name}» en la sede.`,
              'DUPLICATE_SPACE',
            );
          }
        }

        const updated = await this.writer.updateSpace(
          scope,
          spaceId,
          {
            ...(nextName !== undefined ? { name: nextName } : {}),
            ...(command.capacity !== undefined
              ? { capacity: command.capacity }
              : {}),
            ...(colorToken !== undefined ? { colorToken } : {}),
            ...(command.isExclusive !== undefined
              ? { isExclusive: command.isExclusive }
              : {}),
            ...(command.isActive !== undefined
              ? { isActive: command.isActive }
              : {}),
          },
          tx,
        );
        if (!updated) {
          throw new NotFoundDomainException(
            'El espacio físico no existe en esta sede.',
          );
        }

        await this.audit.record(
          {
            action: 'SPACE_UPDATED',
            entity: 'CongregationSpace',
            entityId: updated.id,
            actor: tenant,
            changes: buildAuditChanges(
              {
                capacity: current.capacity,
                isExclusive: current.isExclusive,
                isActive: current.isActive,
              },
              {
                capacity: updated.capacity,
                isExclusive: updated.isExclusive,
                isActive: updated.isActive,
              },
              ['capacity', 'isExclusive', 'isActive'],
            ),
            ipAddress,
          },
          tx,
        );
        return updated;
      });
    } catch (error) {
      if (isPrismaUniqueViolation(error)) {
        throw new ConflictDomainException(
          'Ya existe un espacio físico con ese nombre en la sede.',
          'DUPLICATE_SPACE',
        );
      }
      throw error;
    }
  }
}
