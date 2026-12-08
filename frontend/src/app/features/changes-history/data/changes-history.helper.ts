import { ReleaseChangeCategory, ReleaseNoteEntry } from './release-notes.generated';

const MONTH_NAMES_ES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
] as const;

const MS_PER_DAY = 86_400_000;

export interface ReleaseCategoryCounts {
  readonly all: number;
  readonly feature: number;
  readonly improvement: number;
  readonly fix: number;
}

export function formatReleaseDateEs(isoDate: string): string {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!parts) {
    return isoDate;
  }
  const year = Number(parts[1]);
  const monthIdx = Number(parts[2]) - 1;
  const day = Number(parts[3]);
  const monthName = MONTH_NAMES_ES[monthIdx] ?? '';
  return `${day} de ${monthName} de ${year}`;
}

export function formatRelativeDateEs(isoDate: string, todayIso: string): string {
  const targetMs = Date.parse(`${isoDate}T00:00:00Z`);
  const todayMs = Date.parse(`${todayIso}T00:00:00Z`);
  if (!Number.isFinite(targetMs) || !Number.isFinite(todayMs)) {
    return '';
  }
  const diffDays = Math.round((todayMs - targetMs) / MS_PER_DAY);
  if (diffDays <= 0) {
    return 'Hoy';
  }
  if (diffDays === 1) {
    return 'Ayer';
  }
  if (diffDays < 7) {
    return `Hace ${diffDays} días`;
  }
  const diffWeeks = Math.floor(diffDays / 7);
  if (diffWeeks === 1) {
    return 'Hace 1 semana';
  }
  if (diffDays < 30) {
    return `Hace ${diffWeeks} semanas`;
  }
  const diffMonths = Math.floor(diffDays / 30);
  if (diffMonths === 1) {
    return 'Hace 1 mes';
  }
  if (diffDays < 365) {
    return `Hace ${diffMonths} meses`;
  }
  const diffYears = Math.floor(diffDays / 365);
  return diffYears === 1 ? 'Hace 1 año' : `Hace ${diffYears} años`;
}

export function normalizeQuery(value: string): string {
  return value
    .trim()
    .replace(/\s+/g, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function countTotals(releases: readonly ReleaseNoteEntry[]): ReleaseCategoryCounts {
  let feature = 0;
  let improvement = 0;
  let fix = 0;
  for (const r of releases) {
    feature += r.features.length;
    improvement += r.improvements.length;
    fix += r.fixes.length;
  }
  return {
    all: feature + improvement + fix,
    feature,
    improvement,
    fix,
  };
}

export function filterReleases(
  releases: readonly ReleaseNoteEntry[],
  category: 'all' | ReleaseChangeCategory,
  query: string,
): readonly ReleaseNoteEntry[] {
  const normalized = normalizeQuery(query);
  const tokens = normalized.length > 0 ? normalized.split(' ').filter(Boolean) : [];
  const bareVersionQuery = normalized.replace(/^v/, '');

  const filtered: ReleaseNoteEntry[] = [];
  for (const release of releases) {
    const versionMatches =
      tokens.length > 0 &&
      (release.version.toLowerCase().includes(bareVersionQuery) ||
        `v${release.version}`.toLowerCase().includes(normalized));

    const matchItem = (raw: string): boolean => {
      if (tokens.length === 0 || versionMatches) {
        return true;
      }
      const haystack = normalizeQuery(raw);
      return tokens.every((token) => haystack.includes(token));
    };

    const features = category === 'all' || category === 'feature' ? release.features.filter((i) => matchItem(i.raw)) : [];
    const improvements =
      category === 'all' || category === 'improvement' ? release.improvements.filter((i) => matchItem(i.raw)) : [];
    const fixes = category === 'all' || category === 'fix' ? release.fixes.filter((i) => matchItem(i.raw)) : [];

    if (features.length + improvements.length + fixes.length > 0) {
      filtered.push({
        version: release.version,
        date: release.date,
        features,
        improvements,
        fixes,
      });
    }
  }

  return filtered;
}
