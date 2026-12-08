import { countTotals, filterReleases, formatRelativeDateEs, formatReleaseDateEs } from './changes-history.helper';
import {
  LATEST_DOCUMENTED_RELEASE_DATE,
  LATEST_DOCUMENTED_RELEASE_VERSION,
  RELEASE_NOTES,
} from './release-notes.generated';

const FORBIDDEN_TECHNICAL_PATTERNS: readonly RegExp[] = [
  /\bSprint\s+\d+\b/i,
  /\bSEC\d+-\d+\b/i,
  /\bGAP-\d+\b/i,
  /\.(ts|js|mjs|scss|css|html|json|md|sql|prisma|astro|yml|yaml)\b/i,
  /\bsrc\//i,
  /\bdocker\//i,
  /\b(Angular|React|NestJS|Fastify|Prisma|MariaDB|MySQL|Redis|Astro|Vitest|Karma|Docker|Dokploy|Nginx|Traefik|SweetAlert|Transloco)\b/i,
  /\b(CORS|CSP|XSS|DOM|ARIA|DTO|SDK|OAuth|JWT|HSTS|MCP|API|endpoint|endpoints|webhook|webhooks|chunks|localStorage|sessionStorage|commits|pipelines|monorepo|standalone|scrypt|P2002|HMAC|base64|seed|JSON-LD|OpenGraph|sitemap|robots|token|tokens|hash|query|SQL|CSV|ICS)\b/i,
  /\bCI\/CD\b/i,
  /\bmigraci/i,
];

function parseSemver(version: string): [number, number, number] {
  const parts = version.split('.').map(Number);
  return [parts[0], parts[1], parts[2]];
}

describe('Release notes data and helpers', () => {
  it('contains valid strictly descending SemVer releases starting with latest version', () => {
    expect(RELEASE_NOTES.length).toBeGreaterThanOrEqual(40);
    expect(RELEASE_NOTES[0].version).toBe(LATEST_DOCUMENTED_RELEASE_VERSION);
    expect(RELEASE_NOTES[0].date).toBe(LATEST_DOCUMENTED_RELEASE_DATE);

    for (let i = 0; i < RELEASE_NOTES.length; i += 1) {
      const current = RELEASE_NOTES[i];
      expect(current.version).toMatch(/^\d+\.\d+\.\d+$/);
      expect(current.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(current.features.length + current.improvements.length + current.fixes.length).toBeGreaterThan(0);

      if (i > 0) {
        const [a0, a1, a2] = parseSemver(RELEASE_NOTES[i - 1].version);
        const [b0, b1, b2] = parseSemver(current.version);
        const cmp = a0 !== b0 ? a0 - b0 : a1 !== b1 ? a1 - b1 : a2 - b2;
        expect(cmp).toBeGreaterThan(0);
      }
    }
  });

  it('contains zero technical jargon across all user-facing release notes', () => {
    for (const release of RELEASE_NOTES) {
      const allItems = [...release.features, ...release.improvements, ...release.fixes];
      for (const item of allItems) {
        for (const pattern of FORBIDDEN_TECHNICAL_PATTERNS) {
          expect(pattern.test(item.raw), `Forbidden pattern ${pattern} found in v${release.version}: ${item.raw}`).toBe(false);
        }
      }
    }
  });

  it('formats long and relative dates in Spanish cleanly', () => {
    expect(formatReleaseDateEs('2026-12-07')).toBe('7 de diciembre de 2026');
    expect(formatRelativeDateEs('2026-12-07', '2026-12-07')).toBe('Hoy');
    expect(formatRelativeDateEs('2026-12-06', '2026-12-07')).toBe('Ayer');
    expect(formatRelativeDateEs('2026-11-30', '2026-12-07')).toBe('Hace 1 semana');
    expect(formatRelativeDateEs('2026-11-08', '2026-12-07')).toBe('Hace 4 semanas');
  });

  it('counts totals and filters accent-insensitively by keyword or version', () => {
    const totals = countTotals(RELEASE_NOTES);
    expect(totals.all).toBe(totals.feature + totals.improvement + totals.fix);
    expect(totals.feature).toBeGreaterThan(0);
    expect(totals.improvement).toBeGreaterThan(0);
    expect(totals.fix).toBeGreaterThan(0);

    const byVersion = filterReleases(RELEASE_NOTES, 'all', 'v0.29.0');
    expect(byVersion.map((r) => r.version)).toEqual(['0.29.0']);

    const accentInsensitive = filterReleases(RELEASE_NOTES, 'fix', 'catalogo');
    expect(accentInsensitive.some((r) => r.version === '0.28.1')).toBe(true);
  });
});
