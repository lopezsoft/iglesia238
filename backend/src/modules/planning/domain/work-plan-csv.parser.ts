import { BusinessRuleException } from '../../../common/errors/domain.exception.js';
import { isIsoDate } from '../../../common/mappers/value-mappers.js';
import {
  collapseSpaces,
  comparableText,
} from '../../../common/text/comparable-text.js';
import type {
  ImportRowError,
  ScheduleEventCategoryValue,
  ScheduleEventScopeValue,
} from './planning.models.js';
import { normalizeAndAssertTimeWindow } from './time-window.js';

export interface ParsedWorkPlanCsvRow {
  readonly rowNumber: number;
  readonly title: string;
  readonly description: string | null;
  readonly category: ScheduleEventCategoryValue;
  readonly scope: ScheduleEventScopeValue;
  readonly proposedStartsOn: string;
  readonly proposedEndsOn: string;
  readonly isAllDay: boolean;
  readonly startMinute: number | null;
  readonly endMinute: number | null;
  readonly preferredSpaceName: string | null;
  readonly estimatedBudget: number | null;
}

export interface ParsedWorkPlanCsvResult {
  readonly rows: readonly ParsedWorkPlanCsvRow[];
  readonly rowErrors: readonly ImportRowError[];
}

const HEADER_ALIASES: Readonly<Record<string, string>> = {
  titulo: 'title',
  actividad: 'title',
  nombre: 'title',
  title: 'title',
  descripcion: 'description',
  detalle: 'description',
  observaciones: 'description',
  description: 'description',
  categoria: 'category',
  tipo: 'category',
  category: 'category',
  alcance: 'scope',
  cobertura: 'scope',
  scope: 'scope',
  fecha_inicio: 'startsOn',
  fecha: 'startsOn',
  inicio: 'startsOn',
  desde: 'startsOn',
  starts_on: 'startsOn',
  startson: 'startsOn',
  fecha_fin: 'endsOn',
  fin: 'endsOn',
  hasta: 'endsOn',
  ends_on: 'endsOn',
  endson: 'endsOn',
  hora_inicio: 'startTime',
  hora_inicial: 'startTime',
  desde_hora: 'startTime',
  start_time: 'startTime',
  starttime: 'startTime',
  hora_fin: 'endTime',
  hora_final: 'endTime',
  hasta_hora: 'endTime',
  end_time: 'endTime',
  endtime: 'endTime',
  todo_el_dia: 'isAllDay',
  dia_completo: 'isAllDay',
  is_all_day: 'isAllDay',
  isallday: 'isAllDay',
  espacio: 'spaceName',
  lugar: 'spaceName',
  espacio_sugerido: 'spaceName',
  space: 'spaceName',
  presupuesto_estimado: 'estimatedBudget',
  presupuesto: 'estimatedBudget',
  costo_estimado: 'estimatedBudget',
  valor_estimado: 'estimatedBudget',
  estimated_budget: 'estimatedBudget',
};

const CATEGORY_ALIASES: Readonly<Record<string, ScheduleEventCategoryValue>> = {
  special_service: 'SPECIAL_SERVICE',
  culto_especial: 'SPECIAL_SERVICE',
  culto: 'SPECIAL_SERVICE',
  servicio_especial: 'SPECIAL_SERVICE',
  campaign: 'CAMPAIGN',
  campana: 'CAMPAIGN',
  confraternidad: 'CAMPAIGN',
  workshop: 'WORKSHOP',
  taller: 'WORKSHOP',
  capacitacion: 'WORKSHOP',
  seminario: 'WORKSHOP',
  retreat: 'RETREAT',
  retiro: 'RETREAT',
  campamento: 'RETREAT',
  ayuno: 'RETREAT',
  vigilia: 'RETREAT',
  evangelism: 'EVANGELISM',
  evangelismo: 'EVANGELISM',
  social_work: 'SOCIAL_WORK',
  obra_social: 'SOCIAL_WORK',
  asistencia_social: 'SOCIAL_WORK',
  fundraising: 'FUNDRAISING',
  pro_fondos: 'FUNDRAISING',
  profondos: 'FUNDRAISING',
  venta: 'FUNDRAISING',
  vbs: 'VBS',
  ebdv: 'VBS',
  escuela_biblica: 'VBS',
  meeting: 'MEETING',
  reunion: 'MEETING',
  junta: 'MEETING',
  anniversary: 'ANNIVERSARY',
  aniversario: 'ANNIVERSARY',
  other: 'OTHER',
  otro: 'OTHER',
  otra: 'OTHER',
};

const SCOPE_ALIASES: Readonly<Record<string, ScheduleEventScopeValue>> = {
  congregation_wide: 'CONGREGATION_WIDE',
  toda_la_iglesia: 'CONGREGATION_WIDE',
  toda_la_sede: 'CONGREGATION_WIDE',
  iglesia: 'CONGREGATION_WIDE',
  general: 'CONGREGATION_WIDE',
  directive_only: 'DIRECTIVE_ONLY',
  interno: 'DIRECTIVE_ONLY',
  interna: 'DIRECTIVE_ONLY',
  solo_directiva: 'DIRECTIVE_ONLY',
  solo_comite: 'DIRECTIVE_ONLY',
  external: 'EXTERNAL',
  externo: 'EXTERNAL',
  externa: 'EXTERNAL',
  fuera_de_sede: 'EXTERNAL',
};

function snakeKey(value: string): string {
  return comparableText(value).replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
}

function detectDelimiter(headerLine: string): string {
  const counts = [
    { delim: ';', count: (headerLine.match(/;/g) ?? []).length },
    { delim: '\t', count: (headerLine.match(/\t/g) ?? []).length },
    { delim: ',', count: (headerLine.match(/,/g) ?? []).length },
  ].sort((a, b) => b.count - a.count);
  return counts[0].count > 0 ? counts[0].delim : ';';
}

function splitDelimitedRows(content: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < content.length; i++) {
    const ch = content[i];
    if (inQuotes) {
      if (ch === '"') {
        if (content[i + 1] === '"') {
          currentField += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      currentRow.push(currentField);
      currentField = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && content[i + 1] === '\n') {
        i++;
      }
      currentRow.push(currentField);
      if (currentRow.some((cell) => cell.trim() !== '')) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = '';
    } else {
      currentField += ch;
    }
  }

  currentRow.push(currentField);
  if (currentRow.some((cell) => cell.trim() !== '')) {
    rows.push(currentRow);
  }
  return rows;
}

function parseFlexibleDate(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return isIsoDate(trimmed) ? trimmed : null;
  }
  const slash = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(trimmed);
  if (slash) {
    const day = slash[1].padStart(2, '0');
    const month = slash[2].padStart(2, '0');
    const year = slash[3];
    const iso = `${year}-${month}-${day}`;
    return isIsoDate(iso) ? iso : null;
  }
  return null;
}

function parseFlexibleTime(raw: string): number | null {
  const clean = comparableText(raw);
  if (!clean) {
    return null;
  }
  const match = /^(\d{1,2}):(\d{2})(?:\s*(am|pm))?$/.exec(clean);
  if (!match) {
    return null;
  }
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  const meridiem = match[3];
  if (meridiem === 'pm' && hour < 12) {
    hour += 12;
  } else if (meridiem === 'am' && hour === 12) {
    hour = 0;
  }
  if (hour === 24 && minute === 0) {
    return 1440;
  }
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    return null;
  }
  return hour * 60 + minute;
}

function parseBooleanCell(raw: string): boolean | null {
  const clean = comparableText(raw);
  if (!clean) {
    return null;
  }
  if (['si', 'yes', 'true', '1', 'x', 'todo el dia'].includes(clean)) {
    return true;
  }
  if (['no', 'false', '0'].includes(clean)) {
    return false;
  }
  return null;
}

function parseBudgetAmount(raw: string): number | null | 'INVALID' {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  const stripped = trimmed.replace(/[$\s]/g, '');
  const normalized =
    /^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(stripped)
      ? stripped.replace(/\./g, '').replace(',', '.')
      : /,\d{1,2}$/.test(stripped) && !stripped.includes('.')
        ? stripped.replace(',', '.')
        : stripped.replace(/,/g, '');
  const value = Number(normalized);
  if (!Number.isFinite(value) || value < 0) {
    return 'INVALID';
  }
  return Math.round(value * 100) / 100;
}

/** Parses CSV/TSV work-plan rows exported from Excel or the official template. */
export function parseWorkPlanCsv(csvText: string): ParsedWorkPlanCsvResult {
  const cleaned = csvText.replace(/^\uFEFF/, '').trim();
  if (!cleaned) {
    throw new BusinessRuleException(
      'El archivo o texto CSV está vacío.',
      'INVALID_IMPORT_FILE',
    );
  }
  const firstLine = cleaned.split(/\r?\n/, 1)[0] ?? '';
  const delimiter = detectDelimiter(firstLine);
  const rawRows = splitDelimitedRows(cleaned, delimiter);
  if (rawRows.length < 2) {
    throw new BusinessRuleException(
      'Incluye la fila de encabezados y al menos una actividad para importar.',
      'INVALID_IMPORT_FILE',
    );
  }

  const headerKeys = rawRows[0].map((cell) => HEADER_ALIASES[snakeKey(cell)] ?? null);
  if (!headerKeys.includes('title') || !headerKeys.includes('startsOn')) {
    throw new BusinessRuleException(
      'Faltan columnas obligatorias en el encabezado: se requieren al menos "titulo" y "fecha_inicio". Descarga la plantilla oficial para evitar errores.',
      'INVALID_IMPORT_FILE',
    );
  }

  const rows: ParsedWorkPlanCsvRow[] = [];
  const rowErrors: ImportRowError[] = [];

  for (let i = 1; i < rawRows.length; i++) {
    const raw = rawRows[i];
    const rowNumber = i + 1;
    const record: Record<string, string> = {};
    headerKeys.forEach((key, colIdx) => {
      if (key) {
        record[key] = (raw[colIdx] ?? '').trim();
      }
    });

    const title = collapseSpaces(record['title'] ?? '');
    if (!title) {
      rowErrors.push({
        rowNumber,
        title: null,
        message: 'La columna título es obligatoria.',
      });
      continue;
    }

    const startsOn = parseFlexibleDate(record['startsOn'] ?? '');
    if (!startsOn) {
      rowErrors.push({
        rowNumber,
        title,
        message: `Fecha inicial inválida ("${record['startsOn'] ?? ''}"). Usa AAAA-MM-DD o DD/MM/AAAA.`,
      });
      continue;
    }

    const endsOnRaw = record['endsOn'] ?? '';
    const endsOn = endsOnRaw ? parseFlexibleDate(endsOnRaw) : startsOn;
    if (!endsOn) {
      rowErrors.push({
        rowNumber,
        title,
        message: `Fecha final inválida ("${endsOnRaw}"). Usa AAAA-MM-DD o DD/MM/AAAA.`,
      });
      continue;
    }

    const rawStartTime = record['startTime'] ?? '';
    const rawEndTime = record['endTime'] ?? '';
    const explicitAllDay = parseBooleanCell(record['isAllDay'] ?? '');
    const impliedAllDay =
      explicitAllDay ??
      (rawStartTime === '' && rawEndTime === ''
        ? true
        : comparableText(rawStartTime) === 'todo el dia');

    let startMinute: number | null = null;
    let endMinute: number | null = null;
    if (!impliedAllDay) {
      startMinute = parseFlexibleTime(rawStartTime);
      endMinute = parseFlexibleTime(rawEndTime);
      if (startMinute === null || endMinute === null) {
        rowErrors.push({
          rowNumber,
          title,
          message:
            'Indica hora_inicio y hora_fin válidas (ej. 19:00 y 21:00) o marca todo_el_dia=SI.',
        });
        continue;
      }
    }

    try {
      normalizeAndAssertTimeWindow({
        startsOn,
        endsOn,
        isAllDay: impliedAllDay,
        startMinute,
        endMinute,
      });
    } catch (error) {
      rowErrors.push({
        rowNumber,
        title,
        message:
          error instanceof Error ? error.message : 'Franja horaria inválida.',
      });
      continue;
    }

    const categoryKey = snakeKey(record['category'] ?? '');
    const category = categoryKey
      ? CATEGORY_ALIASES[categoryKey]
      : ('OTHER' as ScheduleEventCategoryValue);
    if (categoryKey && !category) {
      rowErrors.push({
        rowNumber,
        title,
        message: `Categoría desconocida ("${record['category']}").`,
      });
      continue;
    }

    const scopeKey = snakeKey(record['scope'] ?? '');
    const scope = scopeKey
      ? SCOPE_ALIASES[scopeKey]
      : ('CONGREGATION_WIDE' as ScheduleEventScopeValue);
    if (scopeKey && !scope) {
      rowErrors.push({
        rowNumber,
        title,
        message: `Alcance desconocido ("${record['scope']}"). Usa CONGREGATION_WIDE, DIRECTIVE_ONLY o EXTERNAL.`,
      });
      continue;
    }

    const budget = parseBudgetAmount(record['estimatedBudget'] ?? '');
    if (budget === 'INVALID') {
      rowErrors.push({
        rowNumber,
        title,
        message: `Presupuesto estimado inválido ("${record['estimatedBudget']}").`,
      });
      continue;
    }

    const description = record['description']
      ? collapseSpaces(record['description'])
      : null;
    const preferredSpaceName = record['spaceName']
      ? collapseSpaces(record['spaceName'])
      : null;

    rows.push({
      rowNumber,
      title: title.slice(0, 150),
      description: description ? description.slice(0, 1000) : null,
      category: category ?? 'OTHER',
      scope: scope ?? 'CONGREGATION_WIDE',
      proposedStartsOn: startsOn,
      proposedEndsOn: endsOn,
      isAllDay: impliedAllDay,
      startMinute,
      endMinute,
      preferredSpaceName,
      estimatedBudget: budget,
    });
  }

  return { rows, rowErrors };
}
