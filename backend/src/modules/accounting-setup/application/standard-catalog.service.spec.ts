import { FakeAuditRecorder } from '../../../../test/support/accounting-doubles.js';
import { buildTenantContext } from '../../../../test/support/tenants.js';
import type { PrismaService } from '../../../infrastructure/prisma/prisma.service.js';
import { DENOMINATION_TEMPLATE } from '../../denominations/application/denomination-template.js';
import { StandardCatalogService } from './standard-catalog.service.js';
import {
  STANDARD_CHURCH_ACCOUNTS,
  STANDARD_CHURCH_CONTRIBUTION_TYPES,
  STANDARD_CHURCH_FUNDS,
} from './standard-church-catalog.js';

const actor = buildTenantContext({
  congregationId: 10,
  permissions: ['budgets.manage'],
});

describe('STANDARD_CHURCH_ACCOUNTS invariants', () => {
  it('ensures every child account starts with its parent code, is longer, matches nature, and never collides with DENOMINATION_TEMPLATE postables', () => {
    const templatePostables = new Set(
      DENOMINATION_TEMPLATE.accounts
        .filter((a) => a.isPostable)
        .map((a) => a.code),
    );
    const byCode = new Map(STANDARD_CHURCH_ACCOUNTS.map((a) => [a.code, a]));

    for (const account of STANDARD_CHURCH_ACCOUNTS) {
      expect(templatePostables.has(account.code)).toBe(false);
      if (account.parentCode) {
        const parent = byCode.get(account.parentCode);
        expect(parent).toBeDefined();
        expect(account.code.startsWith(parent!.code)).toBe(true);
        expect(account.code.length).toBeGreaterThan(parent!.code.length);
        expect(account.nature).toBe(parent!.nature);
        expect(parent!.isPostable).toBe(false);
      }
      if (account.defaultFundName) {
        expect(STANDARD_CHURCH_FUNDS).toContain(account.defaultFundName);
      }
    }

    for (const ct of STANDARD_CHURCH_CONTRIBUTION_TYPES) {
      const target = byCode.get(ct.accountCode);
      expect(target).toBeDefined();
      expect(target!.isPostable).toBe(true);
      expect(target!.nature).toBe('INCOME');
    }
  });
});

describe('StandardCatalogService', () => {
  it('creates missing funds, hierarchical accounts and contribution types idempotently', async () => {
    const funds: Array<{
      id: number;
      denominationId: number;
      congregationId: number | null;
      scopeKey: string;
      name: string;
      isActive: boolean;
    }> = [
      {
        id: 1,
        denominationId: 1,
        congregationId: null,
        scopeKey: 'D',
        name: 'Fondo Local',
        isActive: true,
      },
    ];
    const accounts: Array<{
      id: number;
      denominationId: number;
      parentId: number | null;
      code: string;
      legacyCode: string | null;
      name: string;
      nature: 'INCOME' | 'EXPENSE';
      isPostable: boolean;
      isActive: boolean;
      defaultFundId: number | null;
    }> = DENOMINATION_TEMPLATE.accounts.map((a, idx) => ({
      id: idx + 1,
      denominationId: 1,
      parentId: null,
      code: a.code,
      legacyCode: null,
      name: a.name,
      nature: a.nature,
      isPostable: a.isPostable,
      isActive: true,
      defaultFundId: null,
    }));
    const types: Array<{
      id: number;
      denominationId: number;
      category: string;
      code: string;
      name: string;
      accountId: number;
      isActive: boolean;
    }> = [
      {
        id: 1,
        denominationId: 1,
        category: 'TITHE',
        code: 'DIEZMO',
        name: 'Diezmo',
        accountId: 3,
        isActive: true,
      },
    ];

    let nextFundId = 10;
    let nextAccountId = 100;
    let nextTypeId = 200;

    const tx = {
      fund: {
        findMany: vi.fn(async () => [...funds]),
        create: vi.fn(async ({ data }: { data: typeof funds[number] }) => {
          const row = { ...data, id: nextFundId++ };
          funds.push(row);
          return row;
        }),
      },
      account: {
        findMany: vi.fn(async () => [...accounts]),
        update: vi.fn(
          async ({
            where,
            data,
          }: {
            where: { id: number };
            data: Partial<(typeof accounts)[number]>;
          }) => {
            const target = accounts.find((a) => a.id === where.id)!;
            Object.assign(target, data);
            return target;
          },
        ),
        create: vi.fn(
          async ({ data }: { data: (typeof accounts)[number] }) => {
            const row = { ...data, id: nextAccountId++ };
            accounts.push(row);
            return row;
          },
        ),
      },
      contributionType: {
        findMany: vi.fn(async () => [...types]),
        create: vi.fn(async ({ data }: { data: (typeof types)[number] }) => {
          const row = { ...data, id: nextTypeId++ };
          types.push(row);
          return row;
        }),
      },
    };

    const prisma = {
      $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) =>
        fn(tx),
      ),
    } as unknown as PrismaService;
    const audit = new FakeAuditRecorder();
    const service = new StandardCatalogService(prisma, audit);

    const first = await service.apply(actor);
    expect(first.skippedFunds).toBe(1);
    expect(first.createdFunds).toBe(STANDARD_CHURCH_FUNDS.length - 1);
    expect(first.skippedAccounts).toBe(5); // 4, 41, 5, 51, 53
    expect(first.createdAccounts).toBe(STANDARD_CHURCH_ACCOUNTS.length - 5);
    expect(first.createdContributionTypes).toBe(
      STANDARD_CHURCH_CONTRIBUTION_TYPES.length,
    );

    const second = await service.apply(actor);
    expect(second).toEqual({
      createdFunds: 0,
      skippedFunds: STANDARD_CHURCH_FUNDS.length,
      createdAccounts: 0,
      skippedAccounts: STANDARD_CHURCH_ACCOUNTS.length,
      createdContributionTypes: 0,
      skippedContributionTypes: STANDARD_CHURCH_CONTRIBUTION_TYPES.length,
    });
    expect(audit.entries).toHaveLength(2);
    expect(audit.entries[0].action).toBe('STANDARD_CATALOG_APPLIED');
  });
});
