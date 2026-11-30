import { FakeAuditRecorder } from '../../../../test/support/accounting-doubles.js';
import { buildTenantContext } from '../../../../test/support/tenants.js';
import { InvalidInputException } from '../../../common/errors/domain.exception.js';
import type { ReportSignatoriesReader } from '../../../common/reports/report-signatories.js';
import type { PrismaService } from '../../../infrastructure/prisma/prisma.service.js';
import { TreasuryProfileService } from './treasury-profile.service.js';

const congregationTenant = buildTenantContext({
  congregationId: 10,
  permissions: ['budgets.manage'],
});

const wideTenant = buildTenantContext({
  kind: 'DENOMINATION',
  permissions: ['budgets.manage'],
});

function createHarness() {
  const storedRows = new Map<
    string,
    {
      id: number;
      denominationId: number;
      congregationId: number;
      pastorName: string | null;
      pastorDocument: string | null;
      pastorDocumentPlace: string | null;
      treasurerName: string | null;
      fiscalName: string | null;
      motto: string | null;
    }
  >();

  const tx = {
    congregationTreasuryProfile: {
      findUnique: vi.fn(
        async ({ where }: { where: { denominationId_congregationId: { denominationId: number; congregationId: number } } }) => {
          const { denominationId, congregationId } =
            where.denominationId_congregationId;
          return storedRows.get(`${denominationId}:${congregationId}`) ?? null;
        },
      ),
      upsert: vi.fn(
        async ({
          where,
          create,
          update,
        }: {
          where: { denominationId_congregationId: { denominationId: number; congregationId: number } };
          create: Record<string, unknown>;
          update: Record<string, unknown>;
        }) => {
          const { denominationId, congregationId } =
            where.denominationId_congregationId;
          const key = `${denominationId}:${congregationId}`;
          const prev = storedRows.get(key);
          const next = prev
            ? { ...prev, ...update }
            : {
                id: storedRows.size + 1,
                denominationId,
                congregationId,
                pastorName: null,
                pastorDocument: null,
                pastorDocumentPlace: null,
                treasurerName: null,
                fiscalName: null,
                motto: null,
                ...create,
              };
          storedRows.set(key, next as typeof next & { id: number });
          return next;
        },
      ),
    },
  };

  const prisma = {
    congregationTreasuryProfile: tx.congregationTreasuryProfile,
    $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) =>
      fn(tx),
    ),
  } as unknown as PrismaService;

  const signatories: ReportSignatoriesReader = {
    find: vi.fn(async (scope) => {
      const row = storedRows.get(
        `${scope.denominationId}:${scope.congregationId}`,
      );
      return {
        pastorName: row?.pastorName ?? 'Rev. Marcos Live',
        pastorDocument: row?.pastorDocument ?? '73.999.000',
        pastorDocumentPlace: row?.pastorDocumentPlace ?? 'Cartagena',
        treasurerName: row?.treasurerName ?? 'Ana Live',
        fiscalName: row?.fiscalName ?? null,
        motto: row?.motto ?? null,
      };
    }),
  };

  const audit = new FakeAuditRecorder();
  const service = new TreasuryProfileService(prisma, signatories, audit);
  return { service, audit, signatories };
}

describe('TreasuryProfileService', () => {
  it('requires a congregation scope for both reading and updating', async () => {
    const { service } = createHarness();

    await expect(service.get(wideTenant)).rejects.toBeInstanceOf(
      InvalidInputException,
    );
    await expect(
      service.upsert(wideTenant, { pastorName: 'Alguien' }),
    ).rejects.toBeInstanceOf(InvalidInputException);
  });

  it('returns null overrides along with resolved live signatories when nothing is saved yet', async () => {
    const { service } = createHarness();

    const profile = await service.get(congregationTenant);

    expect(profile.congregationId).toBe(10);
    expect(profile.pastorName).toBeNull();
    expect(profile.resolved.pastorName).toBe('Rev. Marcos Live');
    expect(profile.resolved.treasurerName).toBe('Ana Live');
  });

  it('trims values, converts blank inputs to null and records an audit entry', async () => {
    const { service, audit } = createHarness();

    const updated = await service.upsert(congregationTenant, {
      pastorName: '  Rev. Álvaro Mendoza ',
      pastorDocument: ' 73.123.456 ',
      pastorDocumentPlace: '   ',
      treasurerName: 'Marta Ruiz',
      fiscalName: '',
      motto: ' Sal 100:2 ',
    });

    expect(updated).toMatchObject({
      congregationId: 10,
      pastorName: 'Rev. Álvaro Mendoza',
      pastorDocument: '73.123.456',
      pastorDocumentPlace: null,
      treasurerName: 'Marta Ruiz',
      fiscalName: null,
      motto: 'Sal 100:2',
    });
    expect(updated.resolved.pastorName).toBe('Rev. Álvaro Mendoza');
    expect(audit.entries).toHaveLength(1);
    expect(audit.entries[0].action).toBe('TREASURY_PROFILE_UPDATED');
  });
});
