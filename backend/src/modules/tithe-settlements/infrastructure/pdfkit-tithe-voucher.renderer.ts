import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import {
  formatMoney,
  formatPercent,
  formatShortDate,
} from '../../../common/reports/report-format.js';
import type { ReportContextBundle } from '../../../common/reports/report-issuer.js';
import { effectiveRates } from '../application/tithe-allocation.js';
import type { TitheSettlementDetail } from '../application/tithe-settlement.models.js';

const PALETTE = {
  ink: '#14233f',
  muted: '#5b6b86',
  rule: '#c9d2e0',
  primary: '#1f56c4',
  danger: '#d63b3b',
} as const;

const PAGE_WIDTH = 792;
const PAGE_HEIGHT = 612;
const HALF_WIDTH = PAGE_WIDTH / 2;
const MARGIN = 26;

type Doc = InstanceType<typeof PDFDocument>;

function tint(hex: string, amount = 0.92): string {
  const clean = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : PALETTE.primary;
  const channels = [1, 3, 5].map((start) => {
    const value = parseInt(clean.slice(start, start + 2), 16);
    return Math.round(value + (255 - value) * amount)
      .toString(16)
      .padStart(2, '0');
  });
  return `#${channels.join('')}`;
}

/**
 * Comprobante compacto de liquidación de diezmos en media carta por copia
 * (`ORIGINAL · PASTOR` | `COPIA · TESORERÍA`), inspirado en `IMPRIME LIQUIDACIÓN DIEZMO`.
 */
@Injectable()
export class PdfkitTitheVoucherRenderer {
  render(
    detail: TitheSettlementDetail,
    context: ReportContextBundle,
  ): Promise<Buffer> {
    const doc = new PDFDocument({
      size: 'LETTER',
      layout: 'landscape',
      margin: MARGIN,
      info: {
        Title: `Comprobante ${detail.number}`,
        Author: context.letterhead.denominationName,
      },
    });
    return new Promise<Buffer>((resolve, reject) => {
      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
      try {
        drawCopy(doc, detail, context, 0, 'ORIGINAL · PASTOR');
        drawCutLine(doc);
        drawCopy(doc, detail, context, HALF_WIDTH, 'COPIA · TESORERÍA');
        doc.end();
      } catch (error) {
        reject(
          error instanceof Error ? error : new Error('PDF rendering failed'),
        );
      }
    });
  }
}

function drawCutLine(doc: Doc): void {
  doc
    .save()
    .moveTo(HALF_WIDTH, 18)
    .lineTo(HALF_WIDTH, PAGE_HEIGHT - 18)
    .dash(4, { space: 4 })
    .lineWidth(0.6)
    .strokeColor(PALETTE.rule)
    .stroke()
    .undash()
    .restore();
}

function drawCopy(
  doc: Doc,
  detail: TitheSettlementDetail,
  context: ReportContextBundle,
  offsetX: number,
  copyBadge: string,
): void {
  const left = offsetX + MARGIN;
  const width = HALF_WIDTH - MARGIN * 2;
  const accent = context.accentColor ?? PALETTE.primary;
  const softAccent = tint(accent, 0.9);
  const { letterhead, signatories } = context;

  let y = 32;
  const logoWidth = context.logo ? 38 : 0;
  if (context.logo) {
    try {
      doc.image(context.logo, left, y, { fit: [32, 32] });
    } catch {
      // Omit broken logo without aborting voucher generation.
    }
  }

  doc
    .font('Helvetica-Bold')
    .fontSize(7.5)
    .fillColor(PALETTE.muted)
    .text(copyBadge, left, y - 8, { width, align: 'right', lineBreak: false });

  doc
    .font('Helvetica-Bold')
    .fontSize(11)
    .fillColor(accent)
    .text(letterhead.denominationName, left + logoWidth, y, {
      width: width - logoWidth,
    });

  doc.font('Helvetica').fontSize(8).fillColor(PALETTE.muted);
  const locationParts = [
    letterhead.congregationName,
    letterhead.municipalityName,
    letterhead.districtLabel,
  ]
    .filter((item): item is string => Boolean(item && item.trim()))
    .join(' · ');
  if (locationParts) {
    doc.text(locationParts, left + logoWidth, doc.y + 1, {
      width: width - logoWidth,
    });
  }
  if (letterhead.legalName) {
    const nit = letterhead.taxId ? ` · NIT ${letterhead.taxId}` : '';
    doc.text(`${letterhead.legalName}${nit}`, left + logoWidth, doc.y + 1, {
      width: width - logoWidth,
    });
  }

  y = Math.max(doc.y, y + 34) + 8;
  doc
    .moveTo(left, y)
    .lineTo(left + width, y)
    .lineWidth(0.75)
    .strokeColor(PALETTE.rule)
    .stroke();
  y += 10;

  // Title + status
  doc
    .font('Helvetica-Bold')
    .fontSize(13)
    .fillColor(PALETTE.ink)
    .text('LIQUIDACIÓN DE DIEZMOS', left, y, { width: width - 85 });

  if (detail.status === 'VOIDED') {
    doc
      .font('Helvetica-Bold')
      .fontSize(10)
      .fillColor(PALETTE.danger)
      .text('ANULADA', left, y + 2, { width, align: 'right' });
  }

  y += 22;

  // Metadata card
  doc
    .roundedRect(left, y, width, 42, 4)
    .fillAndStroke('#f8fafc', PALETTE.rule);
  doc
    .font('Helvetica')
    .fontSize(8)
    .fillColor(PALETTE.muted)
    .text('Comprobante No.', left + 10, y + 7)
    .text('Fecha liquidación', left + 125, y + 7)
    .text('Periodo cubierto', left + 225, y + 7);
  doc
    .font('Helvetica-Bold')
    .fontSize(9)
    .fillColor(PALETTE.ink)
    .text(detail.number, left + 10, y + 19)
    .text(formatShortDate(detail.settledOn), left + 125, y + 19)
    .text(
      `${formatShortDate(detail.coveredFrom)} - ${formatShortDate(detail.coveredTo)}`,
      left + 225,
      y + 19,
    );

  y += 58;

  // Calculation table matching Excel Sheet 3
  const afterNational =
    Math.round((detail.grossTithe - detail.nationalShare) * 100) / 100;
  const effective = effectiveRates({
    nationalShareRate: detail.nationalShareRate,
    localFundRate: detail.localFundRate,
  });

  const rows: ReadonlyArray<{
    readonly label: string;
    readonly value: number;
    readonly bold?: boolean;
    readonly highlight?: boolean;
  }> = [
    { label: 'Total Diezmos (Bruto)', value: detail.grossTithe, bold: true },
    {
      label: `(-) Aporte T. Nacional (${formatPercent(detail.nationalShareRate)})`,
      value: detail.nationalShare,
    },
    { label: 'Saldo tras T. Nacional', value: afterNational, bold: true },
    {
      label: `(-) Aporte al Fondo Local (${formatPercent(detail.localFundRate)} s/saldo · ${formatPercent(effective.localFundShare)})`,
      value: detail.localFundShare,
    },
    {
      label: `Neto Pastor (${formatPercent(effective.pastorNet)})`,
      value: detail.pastorNet,
      bold: true,
      highlight: true,
    },
  ];

  const rowHeight = 28;
  rows.forEach((row, index) => {
    const rowY = y + index * rowHeight;
    if (row.highlight) {
      doc.rect(left, rowY, width, rowHeight).fill(softAccent);
    } else if (index % 2 === 1) {
      doc.rect(left, rowY, width, rowHeight).fill('#f8fafc');
    }
    doc
      .moveTo(left, rowY + rowHeight)
      .lineTo(left + width, rowY + rowHeight)
      .lineWidth(row.highlight ? 1.1 : 0.4)
      .strokeColor(row.highlight ? accent : PALETTE.rule)
      .stroke();

    doc
      .font(row.bold ? 'Helvetica-Bold' : 'Helvetica')
      .fontSize(row.highlight ? 9.5 : 8.5)
      .fillColor(row.highlight ? accent : PALETTE.ink)
      .text(row.label, left + 8, rowY + 9, { width: width - 115 });

    doc
      .font('Helvetica-Bold')
      .fontSize(row.highlight ? 10 : 9)
      .fillColor(row.highlight ? accent : PALETTE.ink)
      .text(formatMoney(row.value), left + width - 108, rowY + 9, {
        width: 100,
        align: 'right',
        lineBreak: false,
      });
  });

  y += rows.length * rowHeight + 18;

  doc
    .font('Helvetica')
    .fontSize(7.5)
    .fillColor(PALETTE.muted)
    .text(
      `Incluye ${detail.contributionCount} ${detail.contributionCount === 1 ? 'aporte de diezmo' : 'aportes de diezmos'} consolidados.`,
      left,
      y,
      { width },
    );

  // Void note when voided
  if (detail.status === 'VOIDED' && detail.voidReason) {
    doc
      .font('Helvetica-Bold')
      .fontSize(7.5)
      .fillColor(PALETTE.danger)
      .text(`ANULADA · Motivo: ${detail.voidReason}`, left, y + 13, { width });
  }

  // Signatures near bottom of half-sheet
  const sigY = PAGE_HEIGHT - 125;
  const sigColWidth = (width - 24) / 2;
  const pastorDoc = signatories?.pastorDocument
    ? `C.C. ${signatories.pastorDocument}${signatories.pastorDocumentPlace ? ` · ${signatories.pastorDocumentPlace}` : ''}`
    : null;

  drawSignatureSlot(
    doc,
    left,
    sigY,
    sigColWidth,
    signatories?.pastorName ?? 'Pastor(a)',
    signatories?.pastorName ? 'Pastor' : null,
    pastorDoc,
  );
  drawSignatureSlot(
    doc,
    left + sigColWidth + 24,
    sigY,
    sigColWidth,
    signatories?.treasurerName ?? 'Tesorero(a)',
    signatories?.treasurerName ? 'Tesorero(a)' : null,
    null,
  );

  // Bottom motto / biblical verse like the spreadsheet
  const motto = signatories?.motto ?? 'Sal. 100:2 · Servid a Jehová con alegría';
  doc
    .font('Helvetica-Oblique')
    .fontSize(7.5)
    .fillColor(PALETTE.muted)
    .text(motto, left, PAGE_HEIGHT - 44, {
      width,
      align: 'center',
    });
}

function drawSignatureSlot(
  doc: Doc,
  x: number,
  y: number,
  width: number,
  primary: string,
  secondary: string | null,
  tertiary: string | null,
): void {
  doc
    .moveTo(x, y)
    .lineTo(x + width, y)
    .lineWidth(0.75)
    .strokeColor(PALETTE.ink)
    .stroke();
  doc
    .font('Helvetica-Bold')
    .fontSize(8.5)
    .fillColor(PALETTE.ink)
    .text(primary, x, y + 5, { width, align: 'center', lineBreak: false, ellipsis: true });
  let offset = 16;
  if (secondary) {
    doc
      .font('Helvetica')
      .fontSize(7.5)
      .fillColor(PALETTE.muted)
      .text(secondary, x, y + offset, { width, align: 'center', lineBreak: false, ellipsis: true });
    offset += 10;
  }
  if (tertiary) {
    doc
      .font('Helvetica')
      .fontSize(7)
      .fillColor(PALETTE.muted)
      .text(tertiary, x, y + offset, { width, align: 'center', lineBreak: false, ellipsis: true });
  }
}
