import { Inject, Injectable } from '@nestjs/common';
import { requireCongregationScope } from '../../../common/accounting/congregation-scope.js';
import { buildAuditChanges } from '../../../common/audit/audit-changes.js';
import {
  AUDIT_RECORDER,
  type AuditRecorder,
} from '../../../common/audit/audit-recorder.port.js';
import {
  REPORT_SIGNATORIES_READER,
  type CongregationSignatories,
  type ReportSignatoriesReader,
} from '../../../common/reports/report-signatories.js';
import type { TenantContext } from '../../../common/tenancy/tenant-context.js';
import { PrismaTransaction } from '../../../infrastructure/prisma/prisma-transaction.js';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service.js';

export interface TreasuryProfileValues {
  readonly pastorName: string | null;
  readonly pastorDocument: string | null;
  readonly pastorDocumentPlace: string | null;
  readonly treasurerName: string | null;
  readonly fiscalName: string | null;
  readonly motto: string | null;
}

export interface TreasuryProfileView extends TreasuryProfileValues {
  readonly congregationId: number;
  readonly resolved: CongregationSignatories;
}

const EMPTY_VALUES: TreasuryProfileValues = {
  pastorName: null,
  pastorDocument: null,
  pastorDocumentPlace: null,
  treasurerName: null,
  fiscalName: null,
  motto: null,
};

function cleanOptional(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : null;
}

function normalizeInput(
  input: Partial<TreasuryProfileValues>,
): TreasuryProfileValues {
  return {
    pastorName: cleanOptional(input.pastorName),
    pastorDocument: cleanOptional(input.pastorDocument),
    pastorDocumentPlace: cleanOptional(input.pastorDocumentPlace),
    treasurerName: cleanOptional(input.treasurerName),
    fiscalName: cleanOptional(input.fiscalName),
    motto: cleanOptional(input.motto),
  };
}

function toAuditFlags(values: TreasuryProfileValues) {
  return {
    hasPastorOverride: Boolean(values.pastorName),
    hasPastorIdOverride: Boolean(values.pastorDocument),
    hasPlaceOverride: Boolean(values.pastorDocumentPlace),
    hasTreasurerOverride: Boolean(values.treasurerName),
    hasFiscalOverride: Boolean(values.fiscalName),
    motto: values.motto,
  };
}

/**
 * Ficha de tesorería y firmantes por congregación (`CongregationTreasuryProfile`).
 * Complementa con sobrescrituras explícitas los datos vivos de PastoralTerm y Directiva.
 */
@Injectable()
export class TreasuryProfileService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(REPORT_SIGNATORIES_READER)
    private readonly signatories: ReportSignatoriesReader,
    @Inject(AUDIT_RECORDER) private readonly audit: AuditRecorder,
  ) {}

  async get(tenant: TenantContext): Promise<TreasuryProfileView> {
    const scope = requireCongregationScope(
      tenant,
      'consultar los firmantes y la ficha de tesorería',
    );
    const congregationId = scope.requireCongregationId();
    const [stored, resolved] = await Promise.all([
      this.prisma.congregationTreasuryProfile.findUnique({
        where: {
          denominationId_congregationId: {
            denominationId: scope.denominationId,
            congregationId,
          },
        },
        select: {
          pastorName: true,
          pastorDocument: true,
          pastorDocumentPlace: true,
          treasurerName: true,
          fiscalName: true,
          motto: true,
        },
      }),
      this.signatories.find(scope),
    ]);

    return {
      congregationId,
      ...(stored ?? EMPTY_VALUES),
      resolved: resolved ?? EMPTY_VALUES,
    };
  }

  async upsert(
    tenant: TenantContext,
    input: Partial<TreasuryProfileValues>,
  ): Promise<TreasuryProfileView> {
    const scope = requireCongregationScope(
      tenant,
      'actualizar los firmantes y la ficha de tesorería',
    );
    const congregationId = scope.requireCongregationId();
    const normalized = normalizeInput(input);

    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.congregationTreasuryProfile.findUnique({
        where: {
          denominationId_congregationId: {
            denominationId: scope.denominationId,
            congregationId,
          },
        },
        select: {
          id: true,
          pastorName: true,
          pastorDocument: true,
          pastorDocumentPlace: true,
          treasurerName: true,
          fiscalName: true,
          motto: true,
        },
      });

      const saved = await tx.congregationTreasuryProfile.upsert({
        where: {
          denominationId_congregationId: {
            denominationId: scope.denominationId,
            congregationId,
          },
        },
        create: {
          denominationId: scope.denominationId,
          congregationId,
          ...normalized,
        },
        update: normalized,
        select: { id: true },
      });

      await this.audit.record(
        {
          action: 'TREASURY_PROFILE_UPDATED',
          entity: 'CongregationTreasuryProfile',
          entityId: saved.id,
          actor: tenant,
          changes: buildAuditChanges(
            existing ? toAuditFlags(existing) : null,
            toAuditFlags(normalized),
            [
              'hasPastorOverride',
              'hasPastorIdOverride',
              'hasPlaceOverride',
              'hasTreasurerOverride',
              'hasFiscalOverride',
              'motto',
            ],
          ),
        },
        new PrismaTransaction(tx),
      );
    });

    const resolved = await this.signatories.find(scope);
    return {
      congregationId,
      ...normalized,
      resolved: resolved ?? EMPTY_VALUES,
    };
  }
}
