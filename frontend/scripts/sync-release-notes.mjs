import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptsDir = dirname(fileURLToPath(import.meta.url));
const frontendRoot = resolve(scriptsDir, '..');
const releaseNotesMdPath = resolve(frontendRoot, '..', 'RELEASE_NOTES.md');
const outputPath = resolve(
  frontendRoot,
  'src',
  'app',
  'features',
  'changes-history',
  'data',
  'release-notes.generated.ts',
);

const FORBIDDEN_TECHNICAL_PATTERNS = [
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

function parseSemver(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!match) {
    throw new Error(`Invalid SemVer in RELEASE_NOTES.md: "${version}"`);
  }
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function compareSemverDesc(a, b) {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  for (let i = 0; i < 3; i += 1) {
    if (pa[i] !== pb[i]) {
      return pb[i] - pa[i];
    }
  }
  return 0;
}

function parseBoldSegments(raw, lineNumber) {
  const delimiterMatches = raw.match(/\*\*/g);
  if (delimiterMatches && delimiterMatches.length % 2 !== 0) {
    throw new Error(`Unbalanced bold "**" delimiter on RELEASE_NOTES.md line ${lineNumber}`);
  }
  const segments = [];
  const parts = raw.split('**');
  for (let i = 0; i < parts.length; i += 1) {
    const text = parts[i];
    if (text.length === 0) {
      continue;
    }
    segments.push({ text, bold: i % 2 === 1 });
  }
  if (segments.length === 0) {
    throw new Error(`Empty release note item on RELEASE_NOTES.md line ${lineNumber}`);
  }
  return segments;
}

function assertNoForbiddenJargon(text, lineNumber) {
  for (const pattern of FORBIDDEN_TECHNICAL_PATTERNS) {
    const hit = pattern.exec(text);
    if (hit) {
      throw new Error(
        `Technical jargon "${hit[0]}" is not allowed in user-facing RELEASE_NOTES.md (line ${lineNumber})`,
      );
    }
  }
}

function parseReleaseNotes(markdown) {
  const lines = markdown.split(/\r?\n/);
  const entries = [];
  const seenVersions = new Set();
  let currentEntry = null;
  let currentSection = null;

  for (let idx = 0; idx < lines.length; idx += 1) {
    const lineNumber = idx + 1;
    const rawLine = lines[idx].trim();
    if (rawLine.length === 0) {
      continue;
    }
    assertNoForbiddenJargon(rawLine, lineNumber);

    if (rawLine.startsWith('# ')) {
      continue;
    }

    if (rawLine.startsWith('## ')) {
      const headerMatch = /^##\s+(\d+\.\d+\.\d+)\s+-\s+(\d{4}-\d{2}-\d{2})$/.exec(rawLine);
      if (!headerMatch) {
        throw new Error(`Invalid release heading on line ${lineNumber}: "${rawLine}"`);
      }
      const [, version, date] = headerMatch;
      parseSemver(version);
      if (seenVersions.has(version)) {
        throw new Error(`Duplicate version "${version}" in RELEASE_NOTES.md (line ${lineNumber})`);
      }
      if (entries.length > 0 && compareSemverDesc(entries[entries.length - 1].version, version) >= 0) {
        throw new Error(
          `Versions must be strictly descending in RELEASE_NOTES.md: "${version}" after "${entries[entries.length - 1].version}" (line ${lineNumber})`,
        );
      }
      seenVersions.add(version);
      currentEntry = { version, date, features: [], improvements: [], fixes: [] };
      entries.push(currentEntry);
      currentSection = null;
      continue;
    }

    if (rawLine.startsWith('### ')) {
      if (!currentEntry) {
        throw new Error(`Section heading outside release on line ${lineNumber}`);
      }
      if (rawLine === '### Nuevas funciones') {
        currentSection = 'features';
      } else if (rawLine === '### Mejoras') {
        currentSection = 'improvements';
      } else if (rawLine === '### Correcciones') {
        currentSection = 'fixes';
      } else {
        throw new Error(`Unknown release section "${rawLine}" on line ${lineNumber}`);
      }
      continue;
    }

    if (rawLine.startsWith('- ')) {
      if (!currentEntry || !currentSection) {
        throw new Error(`Bullet item outside category section on line ${lineNumber}`);
      }
      const text = rawLine.slice(2).trim();
      const segments = parseBoldSegments(text, lineNumber);
      const plainRaw = segments.map((s) => s.text).join('');
      currentEntry[currentSection].push({ raw: plainRaw, segments });
      continue;
    }

    if (!currentEntry) {
      // Introductory subtitle paragraph before the first release heading.
      continue;
    }

    throw new Error(`Unexpected content in RELEASE_NOTES.md on line ${lineNumber}: "${rawLine}"`);
  }

  if (entries.length === 0) {
    throw new Error('RELEASE_NOTES.md must contain at least one release entry');
  }

  for (const entry of entries) {
    const total = entry.features.length + entry.improvements.length + entry.fixes.length;
    if (total === 0) {
      throw new Error(`Release ${entry.version} has no items in RELEASE_NOTES.md`);
    }
  }

  return entries;
}

if (!existsSync(releaseNotesMdPath)) {
  if (!existsSync(outputPath)) {
    throw new Error(
      `Neither ${releaseNotesMdPath} nor committed ${outputPath} was found; cannot build release notes.`,
    );
  }
  console.log(`Using pre-generated release notes manifest at ${outputPath}`);
  process.exit(0);
}

const markdown = readFileSync(releaseNotesMdPath, 'utf8');
const parsed = parseReleaseNotes(markdown);
const latest = parsed[0];

const tsContent = `// Auto-generated by frontend/scripts/sync-release-notes.mjs from RELEASE_NOTES.md.
// Do not edit by hand; update RELEASE_NOTES.md and run the sync script.

export type ReleaseChangeCategory = 'feature' | 'improvement' | 'fix';

export interface ReleaseTextSegment {
  readonly text: string;
  readonly bold: boolean;
}

export interface ReleaseNoteItem {
  readonly raw: string;
  readonly segments: readonly ReleaseTextSegment[];
}

export interface ReleaseNoteEntry {
  readonly version: string;
  readonly date: string;
  readonly features: readonly ReleaseNoteItem[];
  readonly improvements: readonly ReleaseNoteItem[];
  readonly fixes: readonly ReleaseNoteItem[];
}

export const LATEST_DOCUMENTED_RELEASE_VERSION = ${JSON.stringify(latest.version)};
export const LATEST_DOCUMENTED_RELEASE_DATE = ${JSON.stringify(latest.date)};

export const RELEASE_NOTES: readonly ReleaseNoteEntry[] = ${JSON.stringify(parsed, null, 2)};
`;

mkdirSync(dirname(outputPath), { recursive: true });
writeFileSync(outputPath, tsContent, 'utf8');
console.log(`Synced ${parsed.length} release notes (latest v${latest.version}) -> release-notes.generated.ts`);
