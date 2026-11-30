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

const EXCEL_LEGACY_CODES: readonly string[] = [
  // Ingresos (41..422)
  '41',
  '42',
  '43',
  '44',
  '45',
  '46',
  '47',
  '48',
  '49',
  '410',
  '411',
  '4111',
  '412',
  '413',
  '414',
  '415',
  '416',
  '417',
  '418',
  '419',
  '420',
  '421',
  '422',
  // Egresos Pastores / Inversiones / Eventos
  '51',
  '512',
  '513',
  '514',
  '515',
  '510',
  '5101',
  '5102',
  '511',
  // Damas Dorcas
  '521',
  '522',
  '523',
  '524',
  '525',
  '526',
  '527',
  '528',
  // Escuela Dominical
  '53',
  '531',
  '532',
  '533',
  '534',
  '535',
  // Evangelismo
  '54',
  '541',
  '542',
  // Jóvenes
  '55',
  '551',
  '552',
  '553',
  '554',
  '555',
  '556',
  '557',
  // Obra Social
  '56',
  '561',
  '562',
  // Fondo Local
  '571',
  '572',
  '573',
  '574',
  '575',
  '576',
  '577',
  '578',
  '579',
  '5791',
  '5792',
  '5793',
  '5794',
  '5795',
  '5796',
  '5797',
  '5798',
  '5799',
  '57991',
  '57992',
  // Construcción
  '58',
  '581',
  '582',
  '583',
  '584',
  '585',
  '586',
  // Misiones & Caballeros
  '59',
  '591',
];

function setupHarness(
  seedAccounts?: Array<{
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
  }>,
  seedFunds?: Array<{
    id: number;
    denominationId: number;
    congregationId: number | null;
    scopeKey: string;
    name: string;
    isActive: boolean;
  }>,
) {
  const funds = seedFunds ?? [
    {
      id: 1,
      denominationId: 1,
      congregationId: null,
      scopeKey: 'D',
      name: 'Fondo Local',
      isActive: true,
    },
  ];
  const accounts =
    seedAccounts ??
    DENOMINATION_TEMPLATE.accounts.map((a, idx) => ({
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
  let nextAccountId = 200;
  let nextTypeId = 300;

  const tx = {
    fund: {
      findMany: vi.fn(async () => [...funds]),
      create: vi.fn(async ({ data }: { data: (typeof funds)[number] }) => {
        const row = { ...data, id: nextFundId++ };
        funds.push(row);
        return row;
      }),
    },
    account: {
      findMany: vi.fn(async () => accounts.map((a) => ({ ...a }))),
      findFirst: vi.fn(
        async ({ where }: { where: { code?: string } }) =>
          accounts.find((a) => a.code === where.code) ?? null,
      ),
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
      create: vi.fn(async ({ data }: { data: (typeof accounts)[number] }) => {
        const row = { ...data, id: nextAccountId++ };
        accounts.push(row);
        return row;
      }),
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
  return { service, audit, accounts, funds, tx };
}

describe('STANDARD_CHURCH_ACCOUNTS invariants', () => {
  it('ensures every child account starts with its parent code, is longer, matches nature, has unique codes/legacyCodes, and never collides with DENOMINATION_TEMPLATE postables', () => {
    const templatePostables = new Set(
      DENOMINATION_TEMPLATE.accounts
        .filter((a) => a.isPostable)
        .map((a) => a.code),
    );
    const byCode = new Map<string, (typeof STANDARD_CHURCH_ACCOUNTS)[number]>();
    const seenLegacy = new Set<string>();

    for (const account of STANDARD_CHURCH_ACCOUNTS) {
      expect(byCode.has(account.code)).toBe(false);
      byCode.set(account.code, account);
      expect(templatePostables.has(account.code)).toBe(false);
      if (account.legacyCode !== null) {
        expect(seenLegacy.has(account.legacyCode)).toBe(false);
        seenLegacy.add(account.legacyCode);
      }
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

  it('includes all 89 Excel postable accounts (23 income + 66 expense)', () => {
    const postables = STANDARD_CHURCH_ACCOUNTS.filter((a) => a.isPostable);
    expect(postables).toHaveLength(89);
    const legacySet = new Set(
      postables
        .map((a) => a.legacyCode)
        .filter((c): c is string => c !== null),
    );
    expect(EXCEL_LEGACY_CODES).toHaveLength(89);
    for (const code of EXCEL_LEGACY_CODES) {
      expect(legacySet.has(code)).toBe(true);
    }
  });
});

describe('StandardCatalogService', () => {
  it('creates missing funds, hierarchical accounts and contribution types idempotently', async () => {
    const { service, audit } = setupHarness();

    const first = await service.apply(actor);
    expect(first.skippedFunds).toBe(1);
    expect(first.createdFunds).toBe(STANDARD_CHURCH_FUNDS.length - 1);
    expect(first.skippedAccounts).toBe(5); // 4, 41, 5, 51, 53
    expect(first.updatedAccounts).toBe(0);
    expect(first.createdAccounts).toBe(STANDARD_CHURCH_ACCOUNTS.length - 5);
    expect(first.createdContributionTypes).toBe(
      STANDARD_CHURCH_CONTRIBUTION_TYPES.length,
    );

    const second = await service.apply(actor);
    expect(second).toEqual({
      createdFunds: 0,
      skippedFunds: STANDARD_CHURCH_FUNDS.length,
      createdAccounts: 0,
      updatedAccounts: 0,
      skippedAccounts: STANDARD_CHURCH_ACCOUNTS.length,
      createdContributionTypes: 0,
      skippedContributionTypes: STANDARD_CHURCH_CONTRIBUTION_TYPES.length,
    });
    expect(audit.entries).toHaveLength(2);
    expect(audit.entries[0].action).toBe('STANDARD_CATALOG_APPLIED');
  });

  it('safely upgrades accounts with previous v0.27.0 names without overwriting custom user names', async () => {
    const seed = [
      ...DENOMINATION_TEMPLATE.accounts.map((a, idx) => ({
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
      })),
      {
        id: 50,
        denominationId: 1,
        parentId: null,
        code: '511001',
        legacyCode: '571',
        name: 'Mantenimiento Y Reparación Del Templo', // v0.27.0 previousName
        nature: 'EXPENSE' as const,
        isPostable: true,
        isActive: true,
        defaultFundId: 1,
      },
      {
        id: 51,
        denominationId: 1,
        parentId: null,
        code: '511002',
        legacyCode: '572',
        name: 'Mi Nombre Personalizado', // customized by treasurer
        nature: 'EXPENSE' as const,
        isPostable: true,
        isActive: true,
        defaultFundId: 1,
      },
    ];
    const { service, accounts } = setupHarness(seed);

    const first = await service.apply(actor);

    expect(accounts.find((a) => a.code === '511001')?.name).toBe(
      'Aporte al Distrito',
    );
    expect(accounts.find((a) => a.code === '511002')?.name).toBe(
      'Mi Nombre Personalizado',
    );
    expect(first.updatedAccounts).toBe(1);
    expect(first.skippedAccounts).toBe(6); // 4, 41, 5, 51, 53, 511002
    expect(first.createdAccounts).toBe(STANDARD_CHURCH_ACCOUNTS.length - 7);

    const second = await service.apply(actor);
    expect(second.updatedAccounts).toBe(0);
    expect(second.createdAccounts).toBe(0);
    expect(second.skippedAccounts).toBe(STANDARD_CHURCH_ACCOUNTS.length);
  });

  it('skips accent/case/whitespace variants of existing funds and links new accounts to them', async () => {
    const seedFunds = [
      {
        id: 1,
        denominationId: 1,
        congregationId: null,
        scopeKey: 'D',
        name: 'Fondo Local',
        isActive: true,
      },
      {
        id: 2,
        denominationId: 1,
        congregationId: 10,
        scopeKey: 'C:10',
        name: '  Jovenes  ',
        isActive: true,
      },
      {
        id: 3,
        denominationId: 1,
        congregationId: null,
        scopeKey: 'D',
        name: 'construccion',
        isActive: true,
      },
      // Fondo local de otra congregación no debe impedir crear el compartido ni usarse como defaultFundId
      {
        id: 4,
        denominationId: 1,
        congregationId: 99,
        scopeKey: 'C:99',
        name: 'Damas Dorcas',
        isActive: true,
      },
    ];
    const { service, accounts } = setupHarness(undefined, seedFunds);

    const res = await service.apply(actor);

    expect(res.skippedFunds).toBe(3);
    expect(res.createdFunds).toBe(STANDARD_CHURCH_FUNDS.length - 3);
    expect(res.createdAccounts).toBe(STANDARD_CHURCH_ACCOUNTS.length - 5);
    expect(accounts.find((a) => a.code === '420201')?.defaultFundId).toBe(2);
    expect(accounts.find((a) => a.code === '420801')?.defaultFundId).toBe(3);
    expect(accounts.find((a) => a.code === '420101')?.defaultFundId).not.toBe(
      4,
    );
  });

  it('recovers from unexpected P2002 unique violations on fund, account, or contribution type and finishes creating remaining items', async () => {
    const { service, tx } = setupHarness();

    let firstFundFailed = false;
    tx.fund.create.mockImplementation(async ({ data }) => {
      if (!firstFundFailed && data.name === 'Caballeros') {
        firstFundFailed = true;
        throw Object.assign(new Error('Unique constraint failed'), {
          code: 'P2002',
        });
      }
      const row = { ...data, id: Math.floor(Math.random() * 1000) + 50 };
      return row;
    });

    let firstAccountFailed = false;
    tx.account.create.mockImplementation(async ({ data }) => {
      if (!firstAccountFailed && data.code === '411001') {
        firstAccountFailed = true;
        throw Object.assign(new Error('Unique constraint failed'), {
          code: 'P2002',
        });
      }
      return { ...data, id: Math.floor(Math.random() * 1000) + 500 };
    });

    let firstTypeFailed = false;
    tx.contributionType.create.mockImplementation(async ({ data }) => {
      if (!firstTypeFailed && data.code === 'OFR_DOM_AM') {
        firstTypeFailed = true;
        throw Object.assign(new Error('Unique constraint failed'), {
          code: 'P2002',
        });
      }
      return { ...data, id: Math.floor(Math.random() * 1000) + 800 };
    });

    const res = await service.apply(actor);

    expect(res.skippedFunds).toBe(2); // Fondo Local + Caballeros P2002
    expect(res.createdFunds).toBe(STANDARD_CHURCH_FUNDS.length - 2);
    expect(res.skippedAccounts).toBe(6); // 5 existing + 411001 P2002
    expect(res.createdAccounts).toBe(STANDARD_CHURCH_ACCOUNTS.length - 6);
    expect(res.skippedContributionTypes).toBe(1); // OFR_DOM_AM P2002
    expect(res.createdContributionTypes).toBe(
      STANDARD_CHURCH_CONTRIBUTION_TYPES.length - 1,
    );
  });
});
