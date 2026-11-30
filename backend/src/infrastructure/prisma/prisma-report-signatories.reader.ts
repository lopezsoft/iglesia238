import { Injectable } from '@nestjs/common';
import type {
  CongregationSignatories,
  ReportSignatoriesReader,
} from '../../common/reports/report-signatories.js';
import type { TenantScope } from '../../common/tenancy/tenant-scope.js';
import { Clock } from '../../common/time/bogota-time.js';
import { PrismaService } from './prisma.service.js';

function joinName(
  firstName: string | null | undefined,
  lastName: string | null | undefined,
): string | null {
  const joined = `${firstName ?? ''} ${lastName ?? ''}`
    .replace(/\s+/g, ' ')
    .trim();
  return joined.length > 0 ? joined : null;
}

function cleanText(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : null;
}

@Injectable()
export class PrismaReportSignatoriesReader implements ReportSignatoriesReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
  ) {}

  async find(scope: TenantScope): Promise<CongregationSignatories | null> {
    if (scope.congregationId === null) {
      return null;
    }

    const todayDate = new Date(`${this.clock.today()}T00:00:00.000Z`);

    const [profile, activePastor, directiveOfficers, roleTreasurers] =
      await Promise.all([
        this.prisma.congregationTreasuryProfile.findFirst({
          where: {
            denominationId: scope.denominationId,
            congregationId: scope.congregationId,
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
        this.prisma.pastoralTerm.findFirst({
          where: {
            denominationId: scope.denominationId,
            congregationId: scope.congregationId,
            startedOn: { lte: todayDate },
            OR: [{ endedOn: null }, { endedOn: { gte: todayDate } }],
          },
          orderBy: { startedOn: 'desc' },
          select: {
            pastor: {
              select: {
                firstName: true,
                lastName: true,
                documentNumber: true,
                documentIssuePlace: { select: { name: true } },
              },
            },
          },
        }),
        this.prisma.directiveMember.findMany({
          where: {
            denominationId: scope.denominationId,
            congregationId: scope.congregationId,
            status: { in: ['ACTIVE', 'INTERIM'] },
            directiveTerm: { status: 'ACTIVE' },
            role: { code: { in: ['TREASURER', 'FISCAL'] } },
          },
          orderBy: [{ startedOn: 'desc' }, { id: 'desc' }],
          select: {
            role: { select: { code: true } },
            directiveTerm: {
              select: { directive: { select: { kind: true } } },
            },
            member: {
              select: {
                person: { select: { firstName: true, lastName: true } },
              },
            },
          },
        }),
        this.prisma.userRole.findMany({
          where: {
            denominationId: scope.denominationId,
            congregationId: scope.congregationId,
            revokedAt: null,
            role: { code: 'TREASURER' },
            user: { isActive: true, deletedAt: null },
          },
          orderBy: { id: 'asc' },
          take: 1,
          select: {
            user: {
              select: {
                displayName: true,
                people: {
                  where: { denominationId: scope.denominationId },
                  orderBy: { id: 'asc' },
                  take: 1,
                  select: { firstName: true, lastName: true, fullName: true },
                },
              },
            },
          },
        }),
      ]);

    const pickOfficer = (code: 'TREASURER' | 'FISCAL'): string | null => {
      const candidates = directiveOfficers.filter(
        (item) => item.role.code === code,
      );
      const preferred =
        candidates.find(
          (item) => item.directiveTerm.directive.kind === 'LOCAL_BOARD',
        ) ?? candidates[0];
      return preferred
        ? joinName(
            preferred.member.person.firstName,
            preferred.member.person.lastName,
          )
        : null;
    };

    const treasurerUser = roleTreasurers[0]?.user;
    const treasurerPerson = treasurerUser?.people[0];
    const userTreasurer = treasurerUser
      ? (treasurerPerson
          ? (joinName(treasurerPerson.firstName, treasurerPerson.lastName) ??
            cleanText(treasurerPerson.fullName))
          : null) ?? cleanText(treasurerUser.displayName)
      : null;

    const livePastor = activePastor?.pastor;

    return {
      pastorName:
        cleanText(profile?.pastorName) ??
        (livePastor ? joinName(livePastor.firstName, livePastor.lastName) : null),
      pastorDocument:
        cleanText(profile?.pastorDocument) ??
        cleanText(livePastor?.documentNumber),
      pastorDocumentPlace:
        cleanText(profile?.pastorDocumentPlace) ??
        cleanText(livePastor?.documentIssuePlace?.name),
      treasurerName:
        cleanText(profile?.treasurerName) ??
        pickOfficer('TREASURER') ??
        userTreasurer,
      fiscalName: cleanText(profile?.fiscalName) ?? pickOfficer('FISCAL'),
      motto: cleanText(profile?.motto),
    };
  }
}
