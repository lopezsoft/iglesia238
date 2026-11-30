import { Inject, Injectable } from '@nestjs/common';
import {
  AUDIT_RECORDER,
  type AuditRecorder,
} from '../../../common/audit/audit-recorder.port.js';
import type { TenantContext } from '../../../common/tenancy/tenant-context.js';
import { comparableText } from '../../../common/text/comparable-text.js';
import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaTransaction } from '../../../infrastructure/prisma/prisma-transaction.js';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service.js';
import {
  STANDARD_CHURCH_ACCOUNTS,
  STANDARD_CHURCH_CONTRIBUTION_TYPES,
  STANDARD_CHURCH_FUNDS,
} from './standard-church-catalog.js';

export interface ApplyStandardCatalogResult {
  readonly createdFunds: number;
  readonly skippedFunds: number;
  readonly createdAccounts: number;
  readonly updatedAccounts: number;
  readonly skippedAccounts: number;
  readonly createdContributionTypes: number;
  readonly skippedContributionTypes: number;
}

function isUniqueConstraintError(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    return error.code === 'P2002';
  }
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

/**
 * Carga idempotente del catálogo contable estándar eclesiástico (fondos/comités, plan de cuentas
 * con códigos cortos históricos y tipos de aporte por culto/comité).
 */
@Injectable()
export class StandardCatalogService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(AUDIT_RECORDER) private readonly audit: AuditRecorder,
  ) {}

  async apply(tenant: TenantContext): Promise<ApplyStandardCatalogResult> {
    const scope = tenant.tenantScope();
    const { denominationId, congregationId } = scope;

    return this.prisma.$transaction(async (tx) => {
      const [existingFunds, existingAccounts, existingTypes] = await Promise.all([
        tx.fund.findMany({
          where: { denominationId },
          select: { id: true, name: true, congregationId: true, scopeKey: true },
          orderBy: { id: 'asc' },
        }),
        tx.account.findMany({
          where: { denominationId },
          select: {
            id: true,
            code: true,
            name: true,
            legacyCode: true,
            isPostable: true,
            defaultFundId: true,
          },
        }),
        tx.contributionType.findMany({
          where: { denominationId },
          select: { id: true, code: true },
        }),
      ]);

      // Separar fondos compartidos ('D') de fondos locales visibles en la sede activa,
      // normalizando acentos, mayúsculas y espacios igual que la colación MariaDB utf8mb4_unicode_ci.
      const denomFundsByKey = new Map<string, number>();
      const usableFundsByKey = new Map<string, number>();
      for (const fund of existingFunds) {
        const key = comparableText(fund.name);
        const isDenom = fund.congregationId === null || fund.scopeKey === 'D';
        if (isDenom) {
          if (!denomFundsByKey.has(key)) {
            denomFundsByKey.set(key, fund.id);
          }
          usableFundsByKey.set(key, fund.id);
        } else if (
          congregationId !== null &&
          fund.congregationId === congregationId &&
          !usableFundsByKey.has(key)
        ) {
          usableFundsByKey.set(key, fund.id);
        }
      }

      let createdFunds = 0;
      let skippedFunds = 0;
      for (const name of STANDARD_CHURCH_FUNDS) {
        const key = comparableText(name);
        if (denomFundsByKey.has(key) || usableFundsByKey.has(key)) {
          skippedFunds++;
          continue;
        }
        try {
          const created = await tx.fund.create({
            data: {
              denominationId,
              congregationId: null,
              scopeKey: 'D',
              name,
              isActive: true,
            },
            select: { id: true, name: true },
          });
          const createdKey = comparableText(created.name);
          denomFundsByKey.set(createdKey, created.id);
          usableFundsByKey.set(createdKey, created.id);
          createdFunds++;
        } catch (error) {
          if (!isUniqueConstraintError(error)) {
            throw error;
          }
          const refreshed = await tx.fund.findMany({
            where: { denominationId },
            select: { id: true, name: true, congregationId: true, scopeKey: true },
          });
          const match = refreshed.find((f) => comparableText(f.name) === key);
          if (match) {
            if (match.congregationId === null || match.scopeKey === 'D') {
              denomFundsByKey.set(key, match.id);
            }
            usableFundsByKey.set(key, match.id);
          }
          skippedFunds++;
        }
      }

      const accountByCode = new Map(
        existingAccounts.map((a) => [a.code.trim(), { ...a }]),
      );

      let createdAccounts = 0;
      let updatedAccounts = 0;
      let skippedAccounts = 0;
      for (const entry of STANDARD_CHURCH_ACCOUNTS) {
        const defaultFundId = entry.defaultFundName
          ? (usableFundsByKey.get(comparableText(entry.defaultFundName)) ?? null)
          : null;
        const existing = accountByCode.get(entry.code);
        if (existing) {
          const patch: {
            name?: string;
            legacyCode?: string;
            defaultFundId?: number;
          } = {};
          if (entry.previousName && existing.name === entry.previousName) {
            patch.name = entry.name;
          }
          if (existing.legacyCode === null && entry.legacyCode !== null) {
            patch.legacyCode = entry.legacyCode;
          }
          if (existing.defaultFundId === null && defaultFundId !== null) {
            patch.defaultFundId = defaultFundId;
          }
          if (Object.keys(patch).length > 0) {
            await tx.account.update({
              where: { id: existing.id },
              data: patch,
            });
            Object.assign(existing, patch);
            updatedAccounts++;
          } else {
            skippedAccounts++;
          }
          continue;
        }
        const parent = entry.parentCode
          ? accountByCode.get(entry.parentCode)
          : undefined;
        if (parent && parent.isPostable) {
          await tx.account.update({
            where: { id: parent.id },
            data: { isPostable: false },
          });
          parent.isPostable = false;
        }

        try {
          const created = await tx.account.create({
            data: {
              denominationId,
              parentId: parent?.id ?? null,
              code: entry.code,
              legacyCode: entry.legacyCode,
              name: entry.name,
              nature: entry.nature,
              isPostable: entry.isPostable,
              isActive: true,
              defaultFundId,
            },
            select: {
              id: true,
              code: true,
              name: true,
              legacyCode: true,
              isPostable: true,
              defaultFundId: true,
            },
          });
          accountByCode.set(created.code.trim(), created);
          createdAccounts++;
        } catch (error) {
          if (!isUniqueConstraintError(error)) {
            throw error;
          }
          const matched = await tx.account.findFirst({
            where: { denominationId, code: entry.code },
            select: {
              id: true,
              code: true,
              name: true,
              legacyCode: true,
              isPostable: true,
              defaultFundId: true,
            },
          });
          if (matched) {
            accountByCode.set(matched.code.trim(), { ...matched });
          }
          skippedAccounts++;
        }
      }

      const typeCodes = new Set(existingTypes.map((t) => comparableText(t.code)));
      let createdContributionTypes = 0;
      let skippedContributionTypes = 0;
      for (const entry of STANDARD_CHURCH_CONTRIBUTION_TYPES) {
        const upper = entry.code.toUpperCase();
        const typeKey = comparableText(upper);
        if (typeCodes.has(typeKey)) {
          skippedContributionTypes++;
          continue;
        }
        const account = accountByCode.get(entry.accountCode);
        if (!account) {
          skippedContributionTypes++;
          continue;
        }
        try {
          await tx.contributionType.create({
            data: {
              denominationId,
              category: entry.category,
              code: upper,
              name: entry.name,
              accountId: account.id,
              isActive: true,
            },
          });
          typeCodes.add(typeKey);
          createdContributionTypes++;
        } catch (error) {
          if (!isUniqueConstraintError(error)) {
            throw error;
          }
          typeCodes.add(typeKey);
          skippedContributionTypes++;
        }
      }

      const result: ApplyStandardCatalogResult = {
        createdFunds,
        skippedFunds,
        createdAccounts,
        updatedAccounts,
        skippedAccounts,
        createdContributionTypes,
        skippedContributionTypes,
      };

      await this.audit.record(
        {
          action: 'STANDARD_CATALOG_APPLIED',
          entity: 'Denomination',
          entityId: denominationId,
          actor: tenant,
          changes: {
            createdFunds: { from: 0, to: createdFunds },
            createdAccounts: { from: 0, to: createdAccounts },
            updatedAccounts: { from: 0, to: updatedAccounts },
            createdContributionTypes: {
              from: 0,
              to: createdContributionTypes,
            },
          },
        },
        new PrismaTransaction(tx),
      );

      return result;
    });
  }
}
