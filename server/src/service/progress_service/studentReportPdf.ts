/**
 * server/src/service/progress_service/studentReportPdf.ts
 * Responsibility: Canonical A4 Student Progress Report PDF generator for MindSpark.
 * Uses pdf-lib + fontkit with embedded Inter (400/500/600/700) and DejaVuSans/Unifont
 * Unicode fallbacks, dynamic text measurement, repeated table headers on page breaks,
 * and exact parity with the web Student Progress Report metrics and design tokens.
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { Readable } from 'node:stream';
import * as fontkit from 'fontkit';
import {
  PDFBool,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFString,
  StandardFonts,
  rgb,
  type PDFFont,
  type PDFPage,
} from 'pdf-lib';
import type { StudentProgressReport } from '@shared/types/report.types.js';
import {
  DEFAULT_CLASSIFICATION_THRESHOLDS,
  formatFractionLabel,
  formatPercentage,
  normalizeThresholds,
  weightedPct,
} from '@shared/utils/reportingMetrics.js';
import { config } from '@infra/configuration/index.js';

const require = createRequire(import.meta.url);

// A4 portrait dimensions (pt) and ~16.2mm margins
const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN_X = 46;
const MARGIN_TOP = 46;
const MARGIN_BOTTOM = 52;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2;

// Apple Health / Apple Numbers design palette (exact parity with web report)
const COLOR_INK = rgb(29 / 255, 29 / 255, 31 / 255); // #1D1D1F
const COLOR_INK_2 = rgb(110 / 255, 110 / 255, 115 / 255); // #6E6E73
const COLOR_INK_3 = rgb(142 / 255, 142 / 255, 147 / 255); // #8E8E93
const COLOR_BLUE = rgb(0, 122 / 255, 1); // #007AFF
const COLOR_GREEN = rgb(36 / 255, 138 / 255, 61 / 255); // #248A3D
const COLOR_GREEN_BG = rgb(234 / 255, 247 / 255, 238 / 255); // #EAF7EE
const COLOR_DEVELOPING = rgb(40 / 255, 112 / 255, 207 / 255); // #2870CF
const COLOR_DEVELOPING_BG = rgb(235 / 255, 243 / 255, 254 / 255); // #EBF3FE
const COLOR_AMBER = rgb(178 / 255, 80 / 255, 0); // #B25000
const COLOR_AMBER_BG = rgb(1, 244 / 255, 229 / 255); // #FFF4E5
const COLOR_NEUTRAL = rgb(142 / 255, 142 / 255, 147 / 255); // #8E8E93
const COLOR_SEP = rgb(229 / 255, 229 / 255, 234 / 255); // #E5E5EA
const COLOR_SURFACE_2 = rgb(245 / 255, 245 / 255, 247 / 255); // #F5F5F7

type FontWeight = 'regular' | 'medium' | 'semibold' | 'bold';

const ASSISTANCE_LABEL: Record<string, string> = {
  INDEPENDENT: 'Independent',
  VERBAL_PROMPT: 'Verbal prompt',
  PHYSICAL_GUIDANCE: 'Gesture or light physical help',
  FULL_ASSISTANCE: 'Hand-over-hand',
};

const DIFFICULTY_LABEL: Record<string, string> = {
  EASY: 'Easy',
  MEDIUM: 'Medium',
  HARD: 'Hard',
};

const TIER_LABEL: Record<string, string> = {
  KINDERGARTEN: 'Early Years (3 to 6)',
  EARLY_YEARS: 'Early Years (3 to 6)',
  PRIMARY: 'Primary (7 to 12)',
  TEEN: 'Secondary (13 to 17)',
  SECONDARY: 'Secondary (13 to 17)',
};

const pdfLibFontkitAdapter = {
  create(buffer: Uint8Array) {
    const font = fontkit.create(Buffer.from(buffer));
    if ('createSubset' in font && typeof font.createSubset === 'function') {
      const origCreateSubset = font.createSubset.bind(font);
      (font as unknown as { createSubset: () => unknown }).createSubset = () => {
        const subset = origCreateSubset() as {
          encode?: () => Uint8Array;
          encodeStream?: () => NodeJS.ReadableStream;
        };
        if (typeof subset.encodeStream !== 'function' && typeof subset.encode === 'function') {
          subset.encodeStream = () => Readable.from([Buffer.from(subset.encode!())]);
        }
        return subset;
      };
    }
    return font;
  },
};

type CachedFontKey =
  'inter400' | 'inter500' | 'inter600' | 'inter700' | 'dejavuRegular' | 'dejavuBold' | 'unifont';

const fontBytesCache = new Map<CachedFontKey, Uint8Array>();

/**
 * Uses static literal strings inside require.resolve(...) so @vercel/nft
 * reliably traces and bundles every font asset into Vercel Serverless Functions.
 */
function loadFontBytes(kind: CachedFontKey): Uint8Array | null {
  const existing = fontBytesCache.get(kind);
  if (existing) return existing;

  try {
    let resolvedPath: string;
    switch (kind) {
      case 'inter400':
        resolvedPath = require.resolve('@fontsource/inter/files/inter-all-400-normal.woff');
        break;
      case 'inter500':
        resolvedPath = require.resolve('@fontsource/inter/files/inter-all-500-normal.woff');
        break;
      case 'inter600':
        resolvedPath = require.resolve('@fontsource/inter/files/inter-all-600-normal.woff');
        break;
      case 'inter700':
        resolvedPath = require.resolve('@fontsource/inter/files/inter-all-700-normal.woff');
        break;
      case 'dejavuRegular':
        resolvedPath = require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans.ttf');
        break;
      case 'dejavuBold':
        resolvedPath = require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf');
        break;
      case 'unifont':
        resolvedPath = require.resolve('@fontsource/unifont/files/unifont-latin-400-normal.woff');
        break;
    }
    const bytes = fs.readFileSync(resolvedPath);
    fontBytesCache.set(kind, bytes);
    return bytes;
  } catch {
    return null;
  }
}

/**
 * Cleans control characters, replaces em/en dashes with ordinary hyphens, and normalizes
 * whitespace while preserving Unicode scripts (Latin, Malay, Chinese, Tamil, Arabic/Jawi).
 */
export function toPdfSafeText(input: string): string {
  let cleaned = '';
  for (const ch of input) {
    const cp = ch.codePointAt(0) ?? 0;
    const isDisallowedControl =
      (cp >= 0 && cp <= 8) || cp === 11 || cp === 12 || (cp >= 14 && cp <= 31) || cp === 127;
    if (!isDisallowedControl) {
      if (ch === '\u2014' || ch === '\u2013') {
        cleaned += '-';
      } else {
        cleaned += ch;
      }
    }
  }
  return cleaned.replace(/\s+/g, ' ').trim();
}

export function applyAccessiblePdfMetadata(
  doc: PDFDocument,
  opts: {
    title: string;
    author: string;
    subject: string;
    keywords?: string[];
    lang?: string;
    bookmarks?: Array<{ title: string; pageIndex: number }>;
  },
): void {
  doc.setTitle(toPdfSafeText(opts.title));
  doc.setAuthor(toPdfSafeText(opts.author));
  doc.setSubject(toPdfSafeText(opts.subject));
  doc.setCreator('MindSpark PPDK Digital Learning Platform');
  doc.setProducer('MindSpark Student Progress Report Engine (pdf-lib)');
  if (opts.keywords && opts.keywords.length > 0) {
    doc.setKeywords(opts.keywords.map((k) => toPdfSafeText(k)));
  }

  doc.catalog.set(PDFName.of('Lang'), PDFString.of(opts.lang ?? 'en-MY'));
  doc.catalog.set(PDFName.of('MarkInfo'), doc.context.obj({ Marked: PDFBool.True }));
  doc.catalog.set(
    PDFName.of('ViewerPreferences'),
    doc.context.obj({ DisplayDocTitle: PDFBool.True }),
  );

  const pages = doc.getPages();
  const validBookmarks = (opts.bookmarks ?? []).filter(
    (b) => b.pageIndex >= 0 && b.pageIndex < pages.length && b.title.trim().length > 0,
  );
  if (validBookmarks.length > 0) {
    const outlinesDict = doc.context.obj({
      Type: 'Outlines',
      Count: validBookmarks.length,
    });
    const outlinesRef = doc.context.register(outlinesDict);
    const itemRefs = validBookmarks.map(() => doc.context.nextRef());

    validBookmarks.forEach((bm, idx) => {
      const targetPage = pages[bm.pageIndex];
      const dest = doc.context.obj([targetPage.ref, PDFName.of('Fit')]);
      const itemDict = PDFDict.withContext(doc.context);
      itemDict.set(PDFName.of('Title'), PDFString.of(toPdfSafeText(bm.title)));
      itemDict.set(PDFName.of('Parent'), outlinesRef);
      itemDict.set(PDFName.of('Dest'), dest);
      if (idx > 0) itemDict.set(PDFName.of('Prev'), itemRefs[idx - 1]);
      if (idx < itemRefs.length - 1) itemDict.set(PDFName.of('Next'), itemRefs[idx + 1]);
      doc.context.assign(itemRefs[idx], itemDict);
    });

    outlinesDict.set(PDFName.of('First'), itemRefs[0]);
    outlinesDict.set(PDFName.of('Last'), itemRefs[itemRefs.length - 1]);
    doc.catalog.set(PDFName.of('Outlines'), outlinesRef);
  }
}

interface EmbeddedFontBundle {
  regular: PDFFont;
  medium: PDFFont;
  semibold: PDFFont;
  bold: PDFFont;
  regularChars: Set<number>;
  mediumChars: Set<number>;
  semiboldChars: Set<number>;
  boldChars: Set<number>;
  dejavuRegular: PDFFont | null;
  dejavuBold: PDFFont | null;
  dejavuRegularChars: Set<number>;
  dejavuBoldChars: Set<number>;
  unifont: PDFFont | null;
  unifontChars: Set<number>;
}

interface TextRun {
  text: string;
  font: PDFFont;
}

async function createEmbeddedFonts(
  doc: PDFDocument,
  allTextSamples: string[],
): Promise<EmbeddedFontBundle> {
  doc.registerFontkit(
    pdfLibFontkitAdapter as unknown as Parameters<PDFDocument['registerFontkit']>[0],
  );

  const inter400Bytes = loadFontBytes('inter400');
  const inter500Bytes = loadFontBytes('inter500');
  const inter600Bytes = loadFontBytes('inter600');
  const inter700Bytes = loadFontBytes('inter700');
  const dejavuRegBytes = loadFontBytes('dejavuRegular');
  const dejavuBoldBytes = loadFontBytes('dejavuBold');

  const regular = inter400Bytes
    ? await doc.embedFont(inter400Bytes, { subset: true })
    : dejavuRegBytes
      ? await doc.embedFont(dejavuRegBytes, { subset: true })
      : await doc.embedFont(StandardFonts.Helvetica);

  const bold = inter700Bytes
    ? await doc.embedFont(inter700Bytes, { subset: true })
    : dejavuBoldBytes
      ? await doc.embedFont(dejavuBoldBytes, { subset: true })
      : await doc.embedFont(StandardFonts.HelveticaBold);

  const medium = inter500Bytes ? await doc.embedFont(inter500Bytes, { subset: true }) : regular;
  const semibold = inter600Bytes ? await doc.embedFont(inter600Bytes, { subset: true }) : bold;

  const regularChars = new Set(regular.getCharacterSet());
  const mediumChars = new Set(medium.getCharacterSet());
  const semiboldChars = new Set(semibold.getCharacterSet());
  const boldChars = new Set(bold.getCharacterSet());

  let needsExtendedFallback = false;
  outer: for (const sample of allTextSamples) {
    for (const ch of sample) {
      const cp = ch.codePointAt(0);
      if (cp !== undefined && cp > 0x20 && !regularChars.has(cp)) {
        needsExtendedFallback = true;
        break outer;
      }
    }
  }

  let dejavuRegular: PDFFont | null = null;
  let dejavuBold: PDFFont | null = null;
  let dejavuRegularChars = new Set<number>();
  let dejavuBoldChars = new Set<number>();
  let unifont: PDFFont | null = null;
  let unifontChars = new Set<number>();

  if (needsExtendedFallback) {
    if (dejavuRegBytes) {
      dejavuRegular = await doc.embedFont(dejavuRegBytes, { subset: true });
      dejavuRegularChars = new Set(dejavuRegular.getCharacterSet());
    }
    if (dejavuBoldBytes) {
      dejavuBold = await doc.embedFont(dejavuBoldBytes, { subset: true });
      dejavuBoldChars = new Set(dejavuBold.getCharacterSet());
    }

    let needsUnifont = false;
    uniOuter: for (const sample of allTextSamples) {
      for (const ch of sample) {
        const cp = ch.codePointAt(0);
        if (cp !== undefined && cp > 0x20 && !regularChars.has(cp) && !dejavuRegularChars.has(cp)) {
          needsUnifont = true;
          break uniOuter;
        }
      }
    }
    if (needsUnifont) {
      const unifontBytes = loadFontBytes('unifont');
      if (unifontBytes) {
        unifont = await doc.embedFont(unifontBytes, { subset: true });
        unifontChars = new Set(unifont.getCharacterSet());
      }
    }
  }

  return {
    regular,
    medium,
    semibold,
    bold,
    regularChars,
    mediumChars,
    semiboldChars,
    boldChars,
    dejavuRegular,
    dejavuBold,
    dejavuRegularChars,
    dejavuBoldChars,
    unifont,
    unifontChars,
  };
}

function getFontForWeight(
  fonts: EmbeddedFontBundle,
  weight: FontWeight,
): { font: PDFFont; chars: Set<number>; isHeavy: boolean } {
  if (weight === 'bold') return { font: fonts.bold, chars: fonts.boldChars, isHeavy: true };
  if (weight === 'semibold')
    return { font: fonts.semibold, chars: fonts.semiboldChars, isHeavy: true };
  if (weight === 'medium') return { font: fonts.medium, chars: fonts.mediumChars, isHeavy: false };
  return { font: fonts.regular, chars: fonts.regularChars, isHeavy: false };
}

function segmentTextIntoRuns(
  text: string,
  fonts: EmbeddedFontBundle,
  weight: FontWeight,
): TextRun[] {
  const { font: primaryFont, chars: primaryChars, isHeavy } = getFontForWeight(fonts, weight);
  const runs: TextRun[] = [];

  let currentFont: PDFFont = primaryFont;
  let currentText = '';

  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0x20;
    let chosenFont: PDFFont | null = null;
    let renderedChar = ch;

    if (cp <= 0x20 || primaryChars.has(cp)) {
      chosenFont = primaryFont;
    } else if (fonts.regularChars.has(cp)) {
      chosenFont = fonts.regular;
    } else if (isHeavy && fonts.dejavuBold && fonts.dejavuBoldChars.has(cp)) {
      chosenFont = fonts.dejavuBold;
    } else if (fonts.dejavuRegular && fonts.dejavuRegularChars.has(cp)) {
      chosenFont = fonts.dejavuRegular;
    } else if (fonts.unifont && fonts.unifontChars.has(cp)) {
      chosenFont = fonts.unifont;
    } else {
      chosenFont = primaryFont;
      renderedChar = '';
    }

    if (!renderedChar) continue;

    if (chosenFont !== currentFont) {
      if (currentText) runs.push({ text: currentText, font: currentFont });
      currentFont = chosenFont;
      currentText = renderedChar;
    } else {
      currentText += renderedChar;
    }
  }

  if (currentText) runs.push({ text: currentText, font: currentFont });
  return runs;
}

function measureTextWidth(
  text: string,
  fonts: EmbeddedFontBundle,
  size: number,
  weight: FontWeight = 'regular',
): number {
  const runs = segmentTextIntoRuns(toPdfSafeText(text), fonts, weight);
  let total = 0;
  for (const run of runs) {
    total += run.font.widthOfTextAtSize(run.text, size);
  }
  return total;
}

function drawTextRuns(
  page: PDFPage,
  text: string,
  options: {
    x: number;
    y: number;
    size: number;
    weight?: FontWeight;
    color: ReturnType<typeof rgb>;
    fonts: EmbeddedFontBundle;
    align?: 'left' | 'right';
    maxX?: number;
  },
): void {
  const weight = options.weight ?? 'regular';
  const safe = toPdfSafeText(text);
  if (!safe) return;
  const runs = segmentTextIntoRuns(safe, options.fonts, weight);
  let cursorX = options.x;
  if (options.align === 'right') {
    const totalW = runs.reduce((sum, r) => sum + r.font.widthOfTextAtSize(r.text, options.size), 0);
    cursorX = (options.maxX ?? options.x) - totalW;
  }
  for (const run of runs) {
    page.drawText(run.text, {
      x: cursorX,
      y: options.y,
      size: options.size,
      font: run.font,
      color: options.color,
    });
    cursorX += run.font.widthOfTextAtSize(run.text, options.size);
  }
}

/**
 * Wraps text into lines that strictly fit inside maxWidth, preserving explicit newlines
 * and splitting overly long unbroken tokens gracefully so text never overflows columns.
 */
function wrapText(
  text: string,
  fonts: EmbeddedFontBundle,
  size: number,
  weight: FontWeight,
  maxWidth: number,
): string[] {
  const rawParagraphs = text.replace(/\r\n/g, '\n').split('\n');
  const lines: string[] = [];

  for (let pIdx = 0; pIdx < rawParagraphs.length; pIdx += 1) {
    const safe = toPdfSafeText(rawParagraphs[pIdx]);
    if (!safe) {
      if (pIdx > 0 && pIdx < rawParagraphs.length - 1 && lines.length > 0) {
        lines.push('');
      }
      continue;
    }

    const words = safe.split(' ');
    let current = '';

    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (measureTextWidth(candidate, fonts, size, weight) <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        if (measureTextWidth(word, fonts, size, weight) > maxWidth) {
          let chunk = '';
          for (const ch of word) {
            if (measureTextWidth(chunk + ch, fonts, size, weight) <= maxWidth) {
              chunk += ch;
            } else {
              if (chunk) lines.push(chunk);
              chunk = ch;
            }
          }
          current = chunk;
        } else {
          current = word;
        }
      }
    }
    if (current) lines.push(current);
  }

  return lines;
}

function formatDateReadable(iso: string | undefined, timeZone = config.APP_TIMEZONE): string {
  if (!iso) return 'No Data';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  try {
    return dt.toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone,
    });
  } catch {
    return dt.toISOString().slice(0, 10);
  }
}

function drawBadge(
  page: PDFPage,
  text: string,
  options: {
    x: number;
    yTop: number;
    fonts: EmbeddedFontBundle;
    bgColor: ReturnType<typeof rgb>;
    textColor: ReturnType<typeof rgb>;
    align?: 'left' | 'right';
    maxX?: number;
  },
): number {
  const fontSize = 8.5;
  const padX = 7;
  const height = 16;
  const textW = measureTextWidth(text, options.fonts, fontSize, 'semibold');
  const pillW = textW + padX * 2;
  const leftX = options.align === 'right' ? (options.maxX ?? options.x) - pillW : options.x;

  page.drawRectangle({
    x: leftX,
    y: options.yTop - height,
    width: pillW,
    height,
    color: options.bgColor,
  });

  drawTextRuns(page, text, {
    x: leftX + padX,
    y: options.yTop - 11.2,
    size: fontSize,
    weight: 'semibold',
    color: options.textColor,
    fonts: options.fonts,
  });

  return pillW;
}

class PdfFlow {
  public page: PDFPage;
  public y = PAGE_HEIGHT - MARGIN_TOP;
  public readonly pages: PDFPage[] = [];
  public readonly bookmarks: Array<{ title: string; pageIndex: number }> = [];

  constructor(
    private readonly doc: PDFDocument,
    public readonly fonts: EmbeddedFontBundle,
    private readonly runningLeft: string,
    private readonly runningRight: string,
  ) {
    this.page = this.addPage(false);
  }

  addPage(withRunningHeader = true): PDFPage {
    const p = this.doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    this.pages.push(p);
    this.page = p;
    this.y = PAGE_HEIGHT - MARGIN_TOP;

    if (withRunningHeader) {
      drawTextRuns(p, this.runningLeft, {
        x: MARGIN_X,
        y: PAGE_HEIGHT - 26,
        size: 8.5,
        weight: 'medium',
        color: COLOR_INK_2,
        fonts: this.fonts,
      });
      drawTextRuns(p, this.runningRight, {
        x: PAGE_WIDTH - MARGIN_X,
        y: PAGE_HEIGHT - 26,
        size: 8.5,
        weight: 'regular',
        color: COLOR_INK_3,
        fonts: this.fonts,
        align: 'right',
        maxX: PAGE_WIDTH - MARGIN_X,
      });
      p.drawLine({
        start: { x: MARGIN_X, y: PAGE_HEIGHT - 33 },
        end: { x: PAGE_WIDTH - MARGIN_X, y: PAGE_HEIGHT - 33 },
        thickness: 0.7,
        color: COLOR_SEP,
      });
      this.y = PAGE_HEIGHT - 50;
    }

    return p;
  }

  ensureSpace(requiredHeight: number): boolean {
    if (this.y - requiredHeight < MARGIN_BOTTOM) {
      this.addPage(true);
      return true;
    }
    return false;
  }

  sectionHeading(
    title: string,
    opts?: {
      subtitle?: string;
      keepWithNextHeight?: number;
      bookmark?: boolean;
    },
  ): void {
    const subtitleLines = opts?.subtitle
      ? wrapText(opts.subtitle, this.fonts, 9, 'regular', CONTENT_WIDTH)
      : [];
    const headingHeight =
      20 + (subtitleLines.length > 0 ? subtitleLines.length * 12.5 + 4 : 0) + 12;
    this.ensureSpace(headingHeight + (opts?.keepWithNextHeight ?? 36));

    if (opts?.bookmark) {
      this.bookmarks.push({ title, pageIndex: this.pages.length - 1 });
    }

    drawTextRuns(this.page, title, {
      x: MARGIN_X,
      y: this.y - 13,
      size: 14,
      weight: 'semibold',
      color: COLOR_INK,
      fonts: this.fonts,
    });
    this.y -= 20;

    for (const line of subtitleLines) {
      drawTextRuns(this.page, line, {
        x: MARGIN_X,
        y: this.y - 9,
        size: 9,
        weight: 'regular',
        color: COLOR_INK_2,
        fonts: this.fonts,
      });
      this.y -= 12.5;
    }

    this.y -= 4;
    this.page.drawLine({
      start: { x: MARGIN_X, y: this.y },
      end: { x: PAGE_WIDTH - MARGIN_X, y: this.y },
      thickness: 0.8,
      color: COLOR_SEP,
    });
    this.y -= 12;
  }

  drawTable(opts: {
    columns: Array<{
      header: string;
      width: number;
      align?: 'left' | 'right';
    }>;
    rows: Array<
      Array<{
        text: string;
        weight?: FontWeight;
        color?: ReturnType<typeof rgb>;
      }>
    >;
  }): void {
    const headerHeight = 24;
    const cellPadX = 6;
    const cellPadY = 7;
    const fontSize = 9.5;
    const lineHeight = 13;

    const drawHeaderRow = () => {
      this.page.drawRectangle({
        x: MARGIN_X,
        y: this.y - headerHeight,
        width: CONTENT_WIDTH,
        height: headerHeight,
        color: COLOR_SURFACE_2,
      });
      let colX = MARGIN_X;
      for (const col of opts.columns) {
        drawTextRuns(this.page, col.header, {
          x: col.align === 'right' ? colX + col.width - cellPadX : colX + cellPadX,
          y: this.y - 15,
          size: 8.8,
          weight: 'semibold',
          color: COLOR_INK_2,
          fonts: this.fonts,
          align: col.align ?? 'left',
          maxX: colX + col.width - cellPadX,
        });
        colX += col.width;
      }
      this.page.drawLine({
        start: { x: MARGIN_X, y: this.y - headerHeight },
        end: { x: PAGE_WIDTH - MARGIN_X, y: this.y - headerHeight },
        thickness: 0.8,
        color: COLOR_SEP,
      });
      this.y -= headerHeight;
    };

    // Keep header with at least the first row
    const firstRowLines =
      opts.rows.length > 0
        ? Math.max(
            ...opts.rows[0].map((cell, idx) =>
              Math.max(
                1,
                wrapText(
                  cell.text,
                  this.fonts,
                  fontSize,
                  cell.weight ?? 'regular',
                  opts.columns[idx].width - cellPadX * 2,
                ).length,
              ),
            ),
          )
        : 1;
    const firstRowHeight = firstRowLines * lineHeight + cellPadY * 2;
    this.ensureSpace(headerHeight + firstRowHeight);
    drawHeaderRow();

    for (const row of opts.rows) {
      const wrappedCells = row.map((cell, idx) => {
        const lines = wrapText(
          cell.text,
          this.fonts,
          fontSize,
          cell.weight ?? 'regular',
          opts.columns[idx].width - cellPadX * 2,
        );
        return lines.length > 0 ? lines : ['-'];
      });
      const maxLines = Math.max(...wrappedCells.map((l) => l.length), 1);
      const rowHeight = maxLines * lineHeight + cellPadY * 2;

      if (this.y - rowHeight < MARGIN_BOTTOM) {
        this.addPage(true);
        drawHeaderRow();
      }

      let colX = MARGIN_X;
      for (let idx = 0; idx < row.length; idx += 1) {
        const cell = row[idx];
        const col = opts.columns[idx];
        const lines = wrappedCells[idx];
        let textY = this.y - cellPadY - 9.5;
        for (const line of lines) {
          drawTextRuns(this.page, line, {
            x: col.align === 'right' ? colX + col.width - cellPadX : colX + cellPadX,
            y: textY,
            size: fontSize,
            weight: cell.weight ?? 'regular',
            color: cell.color ?? COLOR_INK,
            fonts: this.fonts,
            align: col.align ?? 'left',
            maxX: colX + col.width - cellPadX,
          });
          textY -= lineHeight;
        }
        colX += col.width;
      }

      this.y -= rowHeight;
      this.page.drawLine({
        start: { x: MARGIN_X, y: this.y },
        end: { x: PAGE_WIDTH - MARGIN_X, y: this.y },
        thickness: 0.6,
        color: COLOR_SEP,
      });
    }
  }
}

export async function generateCanonicalStudentPdf(
  report: StudentProgressReport,
): Promise<Uint8Array> {
  const tz = report.timeZone || config.APP_TIMEZONE;
  const thresholds = normalizeThresholds(report.thresholds ?? DEFAULT_CLASSIFICATION_THRESHOLDS);
  const educatorName = report.assignedEducatorName || 'PPDK USM Educator';
  const periodText = report.periodLabel || report.range;

  const textSamples = [
    report.student.displayName,
    educatorName,
    periodText,
    report.teacherComments?.comments ?? '',
    report.teacherComments?.nextTeachingSteps ?? '',
    report.teacherComments?.updatedBy ?? '',
    ...(report.skillProgress ?? []).map((s) => `${s.skillName} ${s.evidenceNote}`),
    ...(report.historicalComparisons ?? []).map((g) => g.activityTitle),
    ...report.recentAttempts.flatMap((a) => [
      a.activityTitle,
      ...a.educatorNotes.map((n) => `${n.category ?? ''} ${n.educatorName ?? ''} ${n.text}`),
    ]),
  ];

  const doc = await PDFDocument.create();
  const fonts = await createEmbeddedFonts(doc, textSamples);
  const flow = new PdfFlow(
    doc,
    fonts,
    'MindSpark - Student Progress Report',
    `${report.student.displayName} (${periodText})`,
  );

  flow.bookmarks.push({ title: 'Student Overview', pageIndex: 0 });

  // ============================================================================
  // PAGE 1: EDITORIAL HEADER & STUDENT IDENTITY
  // ============================================================================
  const headerTopY = flow.y;

  // Brand eyebrow
  drawTextRuns(flow.page, 'MindSpark', {
    x: MARGIN_X,
    y: headerTopY - 10,
    size: 11,
    weight: 'bold',
    color: COLOR_BLUE,
    fonts,
  });
  const brandW = measureTextWidth('MindSpark', fonts, 11, 'bold');
  drawTextRuns(flow.page, 'PPDK Universiti Sains Malaysia', {
    x: MARGIN_X + brandW + 10,
    y: headerTopY - 10,
    size: 9.5,
    weight: 'medium',
    color: COLOR_INK_2,
    fonts,
  });

  // Right-aligned metadata
  drawTextRuns(flow.page, `Report date: ${formatDateReadable(report.generatedAt, tz)}`, {
    x: PAGE_WIDTH - MARGIN_X,
    y: headerTopY - 10,
    size: 9,
    weight: 'regular',
    color: COLOR_INK_2,
    fonts,
    align: 'right',
    maxX: PAGE_WIDTH - MARGIN_X,
  });
  drawTextRuns(flow.page, `Educator: ${educatorName}`, {
    x: PAGE_WIDTH - MARGIN_X,
    y: headerTopY - 24,
    size: 9,
    weight: 'regular',
    color: COLOR_INK_2,
    fonts,
    align: 'right',
    maxX: PAGE_WIDTH - MARGIN_X,
  });

  // Main report title (24pt bold)
  drawTextRuns(flow.page, 'Student Progress Report', {
    x: MARGIN_X,
    y: headerTopY - 38,
    size: 24,
    weight: 'bold',
    color: COLOR_INK,
    fonts,
  });

  // Reporting period line
  drawTextRuns(flow.page, `Reporting period: ${periodText}`, {
    x: MARGIN_X,
    y: headerTopY - 56,
    size: 10,
    weight: 'regular',
    color: COLOR_INK_2,
    fonts,
  });

  flow.y = headerTopY - 68;
  flow.page.drawLine({
    start: { x: MARGIN_X, y: flow.y },
    end: { x: PAGE_WIDTH - MARGIN_X, y: flow.y },
    thickness: 1,
    color: COLOR_SEP,
  });
  flow.y -= 16;

  // Student identity box (dynamically measured)
  const tierText = report.student.developmentalTier
    ? (TIER_LABEL[report.student.developmentalTier] ?? report.student.developmentalTier)
    : null;
  const levelParts = [tierText, report.student.schoolLevel ?? null].filter(Boolean).join(', ');
  const identityFacts = [
    `Age ${report.student.ageGroup}`,
    levelParts || null,
    `${report.summary.sessionsCount} recorded ${report.summary.sessionsCount === 1 ? 'session' : 'sessions'}`,
    report.summary.lastSessionAt
      ? `Last activity: ${formatDateReadable(report.summary.lastSessionAt, tz)}`
      : 'No activities recorded',
  ]
    .filter(Boolean)
    .join('  |  ');

  const nameLines = wrapText(report.student.displayName, fonts, 14, 'bold', CONTENT_WIDTH - 24);
  const factLines = wrapText(identityFacts, fonts, 9.5, 'regular', CONTENT_WIDTH - 24);
  const identityBoxH = 12 + nameLines.length * 18 + 4 + factLines.length * 13 + 10;

  flow.page.drawRectangle({
    x: MARGIN_X,
    y: flow.y - identityBoxH,
    width: CONTENT_WIDTH,
    height: identityBoxH,
    color: COLOR_SURFACE_2,
    borderColor: COLOR_SEP,
    borderWidth: 0.75,
  });

  let idCursorY = flow.y - 23;
  for (const line of nameLines) {
    drawTextRuns(flow.page, line, {
      x: MARGIN_X + 12,
      y: idCursorY,
      size: 14,
      weight: 'bold',
      color: COLOR_INK,
      fonts,
    });
    idCursorY -= 18;
  }
  idCursorY -= 2;
  for (const line of factLines) {
    drawTextRuns(flow.page, line, {
      x: MARGIN_X + 12,
      y: idCursorY,
      size: 9.5,
      weight: 'regular',
      color: COLOR_INK_2,
      fonts,
    });
    idCursorY -= 13;
  }
  flow.y -= identityBoxH + 22;

  // ============================================================================
  // PERFORMANCE OVERVIEW (5 CONSISTENT KPI CARDS MATCHING WEB REPORT)
  // ============================================================================
  const completionPct = weightedPct(report.summary.completedAttempts, report.summary.totalAttempts);
  const accuracyPct =
    report.summary.weightedAccuracyPct ??
    weightedPct(report.summary.totalCorrect, report.summary.totalQuestions);
  const independencePct =
    report.summary.independentRatePct ?? report.independence?.independentRatePct;

  const classroomMasteryValue = report.sourceBreakdown
    ? report.sourceBreakdown.classroom.attempts > 0
      ? `${Math.round(report.sourceBreakdown.classroom.accuracy)}%`
      : 'No Data'
    : formatPercentage(accuracyPct, 'No Data');
  const classroomMasterySub = report.sourceBreakdown
    ? report.sourceBreakdown.classroom.attempts > 0
      ? `${report.sourceBreakdown.classroom.attempts} classroom attempts`
      : '0 classroom attempts'
    : formatFractionLabel(report.summary.totalCorrect, report.summary.totalQuestions, 'responses');

  const homePracticeValue =
    report.sourceBreakdown && report.sourceBreakdown.home.attempts > 0
      ? `${Math.round(report.sourceBreakdown.home.accuracy)}%`
      : 'No Data';
  const homePracticeSub =
    report.sourceBreakdown && report.sourceBreakdown.home.attempts > 0
      ? `${report.sourceBreakdown.home.attempts} home attempts`
      : '0 home attempts';

  const kpis = [
    {
      label: 'Activities completed',
      value: `${report.summary.completedAttempts}/${report.summary.totalAttempts}`,
      sub:
        completionPct !== null ? `${Math.round(completionPct)}% completion` : 'No attempts logged',
    },
    {
      label: 'Classroom mastery',
      value: classroomMasteryValue,
      sub: classroomMasterySub,
    },
    {
      label: 'Home practice',
      value: homePracticeValue,
      sub: homePracticeSub,
    },
    {
      label: 'Independent rate',
      value: formatPercentage(independencePct, 'No Data'),
      sub:
        (report.independence?.knownAssistanceResponses ?? 0) > 0
          ? `${report.independence?.independentResponses ?? 0} of ${report.independence?.knownAssistanceResponses ?? 0} classified`
          : 'Not classified',
    },
    {
      label: 'Observations',
      value: `${report.summary.notesCount}`,
      sub: 'Educator notes',
    },
  ];

  const cardGap = 8;
  const cardWidth = (CONTENT_WIDTH - cardGap * 4) / 5;
  const cardInnerW = cardWidth - 14;

  const measuredKpis = kpis.map((kpi) => {
    const labelLines = wrapText(kpi.label, fonts, 8.5, 'medium', cardInnerW);
    const subLines = wrapText(kpi.sub, fonts, 8.2, 'regular', cardInnerW);
    return { ...kpi, labelLines, subLines };
  });

  const maxLabelLines = Math.max(...measuredKpis.map((k) => k.labelLines.length), 1);
  const maxSubLines = Math.max(...measuredKpis.map((k) => k.subLines.length), 1);
  const kpiCardHeight = 12 + maxLabelLines * 11.5 + 24 + maxSubLines * 11 + 10;

  flow.sectionHeading('Performance overview', {
    keepWithNextHeight: kpiCardHeight + 12,
  });

  measuredKpis.forEach((kpi, idx) => {
    const x = MARGIN_X + idx * (cardWidth + cardGap);
    flow.page.drawRectangle({
      x,
      y: flow.y - kpiCardHeight,
      width: cardWidth,
      height: kpiCardHeight,
      color: COLOR_SURFACE_2,
      borderColor: COLOR_SEP,
      borderWidth: 0.7,
    });

    let ky = flow.y - 17;
    for (const line of kpi.labelLines) {
      drawTextRuns(flow.page, line, {
        x: x + 7,
        y: ky,
        size: 8.5,
        weight: 'medium',
        color: COLOR_INK_2,
        fonts,
      });
      ky -= 11.5;
    }

    const valueY = flow.y - 12 - maxLabelLines * 11.5 - 16;
    drawTextRuns(flow.page, kpi.value, {
      x: x + 7,
      y: valueY,
      size: 16,
      weight: 'bold',
      color: COLOR_INK,
      fonts,
    });

    let subY = valueY - 14;
    for (const line of kpi.subLines) {
      drawTextRuns(flow.page, line, {
        x: x + 7,
        y: subY,
        size: 8.2,
        weight: 'regular',
        color: COLOR_INK_2,
        fonts,
      });
      subY -= 11;
    }
  });
  flow.y -= kpiCardHeight + 22;

  // ============================================================================
  // LEARNING PROGRESS BY SKILL (ZERO TRUNCATION OF SKILL EXPLANATIONS)
  // ============================================================================
  const skills = report.skillProgress ?? [];
  flow.sectionHeading('Learning progress', {
    subtitle: `Consistent at ${thresholds.consistentMinPct}% or above, Developing from ${thresholds.developingMinPct}%, minimum ${thresholds.minValidResponses} responses across ${thresholds.minDistinctSessions} sessions.`,
    keepWithNextHeight: 62,
    bookmark: true,
  });

  if (skills.length === 0) {
    drawTextRuns(flow.page, 'No skill activity recorded in this reporting period.', {
      x: MARGIN_X,
      y: flow.y - 10,
      size: 10,
      weight: 'regular',
      color: COLOR_INK_2,
      fonts,
    });
    flow.y -= 24;
  } else {
    for (const skill of skills) {
      const isInsufficient = skill.classification === 'INSUFFICIENT_DATA';
      const badgeStyle =
        skill.classification === 'CONSISTENT'
          ? { fg: COLOR_GREEN, bg: COLOR_GREEN_BG }
          : skill.classification === 'DEVELOPING'
            ? { fg: COLOR_DEVELOPING, bg: COLOR_DEVELOPING_BG }
            : skill.classification === 'EMERGING'
              ? { fg: COLOR_AMBER, bg: COLOR_AMBER_BG }
              : { fg: COLOR_INK_2, bg: COLOR_SURFACE_2 };

      const pctText = formatPercentage(skill.accuracyPct, 'No Data');
      const badgeW = measureTextWidth(skill.classificationLabel, fonts, 8.5, 'semibold') + 14;
      const pctW = measureTextWidth(pctText, fonts, 11, 'bold');
      const rightReserve = badgeW + pctW + 18;
      const leftMaxW = Math.max(180, CONTENT_WIDTH - rightReserve);

      const titleLines = wrapText(skill.skillName, fonts, 11, 'semibold', leftMaxW);
      const countsText =
        skill.totalQuestions > 0
          ? `${skill.totalCorrect} of ${skill.totalQuestions} correct, ${skill.sessionsCount} ${skill.sessionsCount === 1 ? 'session' : 'sessions'}`
          : `${skill.attemptsCount} incomplete`;
      const countsLines = wrapText(countsText, fonts, 9, 'regular', CONTENT_WIDTH);

      const deltaSuffix =
        skill.comparableDeltaPts !== null
          ? `  |  Same-task change: ${skill.comparableDeltaPts > 0 ? `+${Math.round(skill.comparableDeltaPts)} pts` : skill.comparableDeltaPts < 0 ? `${Math.round(skill.comparableDeltaPts)} pts` : 'No change'}`
          : '';
      const explanationLines = wrapText(
        `${skill.evidenceNote}${deltaSuffix}`,
        fonts,
        9,
        'regular',
        CONTENT_WIDTH,
      );

      const blockHeight =
        titleLines.length * 14.5 +
        countsLines.length * 12.5 +
        14 + // progress bar + spacing
        explanationLines.length * 12.5 +
        14; // bottom padding + hairline

      flow.ensureSpace(blockHeight);
      const rowTopY = flow.y;

      // Right side: badge & percentage
      drawBadge(flow.page, skill.classificationLabel, {
        x: PAGE_WIDTH - MARGIN_X,
        yTop: rowTopY,
        fonts,
        bgColor: badgeStyle.bg,
        textColor: badgeStyle.fg,
        align: 'right',
        maxX: PAGE_WIDTH - MARGIN_X,
      });
      drawTextRuns(flow.page, pctText, {
        x: PAGE_WIDTH - MARGIN_X - badgeW - 10,
        y: rowTopY - 12,
        size: 11,
        weight: 'bold',
        color: COLOR_INK,
        fonts,
        align: 'right',
        maxX: PAGE_WIDTH - MARGIN_X - badgeW - 10,
      });

      // Left side: wrapped skill name + counts
      let sy = rowTopY - 12;
      for (const line of titleLines) {
        drawTextRuns(flow.page, line, {
          x: MARGIN_X,
          y: sy,
          size: 11,
          weight: 'semibold',
          color: COLOR_INK,
          fonts,
        });
        sy -= 14.5;
      }
      for (const line of countsLines) {
        drawTextRuns(flow.page, line, {
          x: MARGIN_X,
          y: sy,
          size: 9,
          weight: 'regular',
          color: COLOR_INK_2,
          fonts,
        });
        sy -= 12.5;
      }

      // Progress bar (muted grey for insufficient data so it never implies mastery)
      const barY = sy - 3;
      flow.page.drawRectangle({
        x: MARGIN_X,
        y: barY,
        width: CONTENT_WIDTH,
        height: 6,
        color: COLOR_SURFACE_2,
        borderColor: COLOR_SEP,
        borderWidth: 0.5,
      });
      if (skill.accuracyPct !== null && skill.accuracyPct > 0) {
        const fillW = Math.max(3, (CONTENT_WIDTH * Math.min(100, skill.accuracyPct)) / 100);
        flow.page.drawRectangle({
          x: MARGIN_X,
          y: barY,
          width: fillW,
          height: 6,
          color: isInsufficient ? COLOR_NEUTRAL : badgeStyle.fg,
        });
      }
      sy = barY - 12;

      // Full non-truncated explanation
      for (const line of explanationLines) {
        drawTextRuns(flow.page, line, {
          x: MARGIN_X,
          y: sy,
          size: 9,
          weight: 'regular',
          color: COLOR_INK_2,
          fonts,
        });
        sy -= 12.5;
      }

      flow.y = rowTopY - blockHeight;
      flow.page.drawLine({
        start: { x: MARGIN_X, y: flow.y + 4 },
        end: { x: PAGE_WIDTH - MARGIN_X, y: flow.y + 4 },
        thickness: 0.6,
        color: COLOR_SEP,
      });
      flow.y -= 6;
    }
    flow.y -= 10;
  }

  // ============================================================================
  // INDEPENDENCE AND ASSISTANCE (FLOWS NATURALLY WITH ZERO WASTED SPACE)
  // ============================================================================
  const ind = report.independence;
  if (ind) {
    flow.sectionHeading('Independence and assistance', {
      subtitle:
        'Correct responses and support levels are reported separately. Unrecorded assistance metadata is never counted as independent.',
      keepWithNextHeight: 110,
      bookmark: true,
    });

    const summaryText =
      ind.knownAssistanceResponses > 0
        ? `Independent response rate: ${formatPercentage(ind.independentRatePct, 'No Data')} (${ind.independentResponses} of ${ind.knownAssistanceResponses} classified responses)`
        : 'Independent response rate: No Data (no classified responses in period)';
    const summaryLines = wrapText(summaryText, fonts, 10.5, 'semibold', CONTENT_WIDTH - 24);
    const summaryH = summaryLines.length * 14.5 + 16;
    flow.ensureSpace(summaryH + 10);
    flow.page.drawRectangle({
      x: MARGIN_X,
      y: flow.y - summaryH,
      width: CONTENT_WIDTH,
      height: summaryH,
      color: COLOR_SURFACE_2,
      borderColor: COLOR_SEP,
      borderWidth: 0.7,
    });
    let sumY = flow.y - 19;
    for (const line of summaryLines) {
      drawTextRuns(flow.page, line, {
        x: MARGIN_X + 12,
        y: sumY,
        size: 10.5,
        weight: 'semibold',
        color: COLOR_INK,
        fonts,
      });
      sumY -= 14.5;
    }
    flow.y -= summaryH + 10;

    flow.drawTable({
      columns: [
        { header: 'Assistance category', width: 195 },
        { header: 'Description', width: 228 },
        { header: 'Count', width: 80, align: 'right' },
      ],
      rows: [
        [
          { text: 'Independent responses', weight: 'medium' },
          {
            text:
              ind.knownAssistanceResponses > 0
                ? `${formatPercentage(ind.independentRatePct, 'No Data')} of classified responses`
                : 'No classified responses',
            color: COLOR_INK_2,
          },
          { text: String(ind.independentResponses), weight: 'semibold' },
        ],
        [
          { text: 'Verbal prompts', weight: 'medium' },
          { text: 'Spoken cues or reminders', color: COLOR_INK_2 },
          { text: String(ind.verbalPromptResponses), weight: 'semibold' },
        ],
        [
          { text: 'Visual prompts', weight: 'medium' },
          { text: 'On-screen hints or visual cues', color: COLOR_INK_2 },
          { text: String(ind.visualPromptResponses), weight: 'semibold' },
        ],
        [
          { text: 'Gesture or physical assistance', weight: 'medium' },
          { text: 'Pointing, modelling or hand guidance', color: COLOR_INK_2 },
          {
            text: String(ind.gestureAssistanceResponses + ind.physicalAssistanceResponses),
            weight: 'semibold',
          },
        ],
        [
          { text: 'Guided responses', weight: 'medium' },
          { text: 'Completed with educator guidance', color: COLOR_INK_2 },
          { text: String(ind.guidedRetryResponses), weight: 'semibold' },
        ],
        [
          { text: 'Retries recorded', weight: 'medium' },
          {
            text: `${ind.retryResponses} responses with retry (${formatPercentage(ind.retryRatePct, 'No Data')})`,
            color: COLOR_INK_2,
          },
          { text: String(ind.totalRetries), weight: 'semibold' },
        ],
        [
          { text: 'Unrecorded assistance metadata', weight: 'medium', color: COLOR_INK_2 },
          { text: 'Excluded from independent response rate', color: COLOR_INK_2 },
          { text: String(ind.missingAssistanceResponses), weight: 'semibold', color: COLOR_INK_2 },
        ],
      ],
    });

    if (ind.missingAssistanceResponses > 0) {
      const noteText = `${ind.missingAssistanceResponses} scored ${ind.missingAssistanceResponses === 1 ? 'response has' : 'responses have'} unrecorded assistance metadata and ${ind.missingAssistanceResponses === 1 ? 'is' : 'are'} reported separately from classified responses.`;
      const noteLines = wrapText(noteText, fonts, 9, 'regular', CONTENT_WIDTH);
      flow.ensureSpace(noteLines.length * 12.5 + 10);
      flow.y -= 8;
      for (const line of noteLines) {
        drawTextRuns(flow.page, line, {
          x: MARGIN_X,
          y: flow.y - 9,
          size: 9,
          weight: 'regular',
          color: COLOR_INK_2,
          fonts,
        });
        flow.y -= 12.5;
      }
    }
    flow.y -= 18;
  }

  // Start Learning Details cleanly on Page 2 when Page 1 holds the Student Overview;
  // if Learning Progress / Independence already flowed onto Page 2+, continue seamlessly without empty gaps.
  if (flow.pages.length === 1) {
    flow.addPage(true);
  }

  // ============================================================================
  // LIKE-FOR-LIKE ACTIVITY COMPARISON TABLE
  // ============================================================================
  const comparisons = report.historicalComparisons ?? [];
  if (comparisons.length > 0) {
    flow.sectionHeading('Like-for-like activity comparison', {
      subtitle: 'Compares completed attempts only within the same activity and difficulty level.',
      keepWithNextHeight: 60,
      bookmark: true,
    });

    flow.drawTable({
      columns: [
        { header: 'Activity', width: 205 },
        { header: 'Difficulty', width: 68 },
        { header: 'Completed', width: 62, align: 'right' },
        { header: 'First to latest', width: 88, align: 'right' },
        { header: 'Change', width: 80, align: 'right' },
      ],
      rows: comparisons.map((group) => {
        const canCompare = group.completedCount >= 2;
        const delta = Math.round(group.accuracyDeltaPts);
        const changeLabel = !canCompare
          ? 'Need 2'
          : delta > 0
            ? `+${delta} pts`
            : delta < 0
              ? `${delta} pts`
              : '0 pts';
        const changeColor = !canCompare
          ? COLOR_INK_2
          : delta > 0
            ? COLOR_GREEN
            : delta < 0
              ? COLOR_AMBER
              : COLOR_INK_2;

        return [
          { text: group.activityTitle, weight: 'medium' },
          { text: DIFFICULTY_LABEL[group.difficulty] ?? group.difficulty, color: COLOR_INK_2 },
          { text: String(group.completedCount), weight: 'medium' },
          {
            text: canCompare
              ? `${Math.round(group.firstAccuracyPct)}% to ${Math.round(group.latestAccuracyPct)}%`
              : `${Math.round(group.latestAccuracyPct)}%`,
          },
          { text: changeLabel, weight: 'semibold', color: changeColor },
        ];
      }),
    });
    flow.y -= 18;
  }

  // ============================================================================
  // LEARNING HISTORY TABLE (ALL ATTEMPTS IN REPORTING PERIOD)
  // ============================================================================
  flow.sectionHeading('Learning history', {
    keepWithNextHeight: 60,
    bookmark: true,
  });

  if (report.recentAttempts.length === 0) {
    drawTextRuns(flow.page, 'No learning sessions recorded in this period.', {
      x: MARGIN_X,
      y: flow.y - 10,
      size: 10,
      weight: 'regular',
      color: COLOR_INK_2,
      fonts,
    });
    flow.y -= 24;
  } else {
    flow.drawTable({
      columns: [
        { header: 'Date', width: 76 },
        { header: 'Activity', width: 157 },
        { header: 'Difficulty', width: 56 },
        { header: 'Status', width: 62 },
        { header: 'Score', width: 72, align: 'right' },
        { header: 'Retries', width: 42, align: 'right' },
        { header: 'Notes', width: 38, align: 'right' },
      ],
      rows: report.recentAttempts.map((attempt) => {
        const scoreStr =
          attempt.totalQuestions > 0
            ? `${attempt.correctCount}/${attempt.totalQuestions} (${Math.round(attempt.accuracy)}%)`
            : 'No score';
        const statusStr =
          attempt.status === 'COMPLETED'
            ? 'Completed'
            : attempt.status === 'IN_PROGRESS'
              ? 'In progress'
              : 'Stopped';
        return [
          { text: formatDateReadable(attempt.startedAt, tz), color: COLOR_INK_2 },
          { text: attempt.activityTitle, weight: 'medium' },
          { text: DIFFICULTY_LABEL[attempt.difficulty] ?? attempt.difficulty, color: COLOR_INK_2 },
          {
            text: statusStr,
            color: attempt.status === 'COMPLETED' ? COLOR_GREEN : COLOR_INK_2,
          },
          { text: scoreStr, weight: 'medium' },
          { text: String(attempt.retries), color: COLOR_INK_2 },
          { text: String(attempt.educatorNotes.length), color: COLOR_INK_2 },
        ];
      }),
    });
    flow.y -= 18;
  }

  // ============================================================================
  // TEACHER OBSERVATIONS & COMMENTS
  // ============================================================================
  flow.sectionHeading('Teacher observations and comments', {
    keepWithNextHeight: 70,
    bookmark: true,
  });

  const allNotes = report.recentAttempts
    .flatMap((a) => a.educatorNotes.map((n) => ({ ...n, activityTitle: a.activityTitle })))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  if (allNotes.length === 0) {
    drawTextRuns(flow.page, 'No session observations recorded in this period.', {
      x: MARGIN_X,
      y: flow.y - 10,
      size: 10,
      weight: 'regular',
      color: COLOR_INK_2,
      fonts,
    });
    flow.y -= 24;
  } else {
    for (const note of allNotes) {
      const assistText = ASSISTANCE_LABEL[note.assistanceLevel] ?? note.assistanceLevel;
      const metaText = [
        note.category ?? null,
        note.activityTitle,
        formatDateReadable(note.createdAt, tz),
        note.educatorName ?? 'Educator',
      ]
        .filter(Boolean)
        .join('  |  ');

      const pillW = measureTextWidth(assistText, fonts, 8.5, 'semibold') + 14;
      const metaMaxW = Math.max(180, CONTENT_WIDTH - pillW - 10);
      const metaLines = wrapText(metaText, fonts, 9, 'medium', metaMaxW);
      const bodyLines = wrapText(
        note.text || 'No comment text recorded.',
        fonts,
        10,
        'regular',
        CONTENT_WIDTH,
      );

      const headerH = Math.max(18, metaLines.length * 12.5);
      const noteBlockH = headerH + 6 + bodyLines.length * 14.5 + 12;

      flow.ensureSpace(noteBlockH);
      const startY = flow.y;

      drawBadge(flow.page, assistText, {
        x: MARGIN_X,
        yTop: startY,
        fonts,
        bgColor: COLOR_SURFACE_2,
        textColor: COLOR_INK_2,
      });

      let my = startY - 11.2;
      for (const line of metaLines) {
        drawTextRuns(flow.page, line, {
          x: MARGIN_X + pillW + 8,
          y: my,
          size: 9,
          weight: 'medium',
          color: COLOR_INK_2,
          fonts,
        });
        my -= 12.5;
      }

      let by = startY - headerH - 12;
      for (const line of bodyLines) {
        drawTextRuns(flow.page, line, {
          x: MARGIN_X,
          y: by,
          size: 10,
          weight: 'regular',
          color: COLOR_INK,
          fonts,
        });
        by -= 14.5;
      }

      flow.y = startY - noteBlockH;
      flow.page.drawLine({
        start: { x: MARGIN_X, y: flow.y + 4 },
        end: { x: PAGE_WIDTH - MARGIN_X, y: flow.y + 4 },
        thickness: 0.6,
        color: COLOR_SEP,
      });
      flow.y -= 6;
    }
    flow.y -= 8;
  }

  // Teacher comments & Next teaching steps (supports arbitrarily long multi-page comments!)
  const commentBlocks = [
    {
      heading: 'Teacher comments',
      body: report.teacherComments?.comments?.trim() || 'No teacher comments recorded.',
    },
    {
      heading: 'Next teaching steps',
      body: report.teacherComments?.nextTeachingSteps?.trim() || 'No next teaching steps recorded.',
    },
  ];

  for (const block of commentBlocks) {
    const wrapped = wrapText(block.body, fonts, 10, 'regular', CONTENT_WIDTH - 24);
    const lineH = 14.5;
    const totalBoxH = 26 + wrapped.length * lineH + 12;

    if (totalBoxH <= PAGE_HEIGHT - MARGIN_TOP - MARGIN_BOTTOM - 20) {
      // Fits cleanly inside a single box on one page
      flow.ensureSpace(totalBoxH + 10);
      flow.page.drawRectangle({
        x: MARGIN_X,
        y: flow.y - totalBoxH,
        width: CONTENT_WIDTH,
        height: totalBoxH,
        color: COLOR_SURFACE_2,
        borderColor: COLOR_SEP,
        borderWidth: 0.75,
      });
      drawTextRuns(flow.page, block.heading, {
        x: MARGIN_X + 12,
        y: flow.y - 18,
        size: 11,
        weight: 'semibold',
        color: COLOR_INK,
        fonts,
      });
      let ty = flow.y - 35;
      for (const line of wrapped) {
        if (line) {
          drawTextRuns(flow.page, line, {
            x: MARGIN_X + 12,
            y: ty,
            size: 10,
            weight: 'regular',
            color: COLOR_INK,
            fonts,
          });
        }
        ty -= lineH;
      }
      flow.y -= totalBoxH + 12;
    } else {
      // Very long comment: paginate cleanly line-by-line without clipping or overlapping
      flow.ensureSpace(48);
      drawTextRuns(flow.page, block.heading, {
        x: MARGIN_X,
        y: flow.y - 12,
        size: 11,
        weight: 'semibold',
        color: COLOR_INK,
        fonts,
      });
      flow.y -= 24;
      for (const line of wrapped) {
        flow.ensureSpace(lineH + 4);
        if (line) {
          drawTextRuns(flow.page, line, {
            x: MARGIN_X,
            y: flow.y - 10,
            size: 10,
            weight: 'regular',
            color: COLOR_INK,
            fonts,
          });
        }
        flow.y -= lineH;
      }
      flow.y -= 14;
    }
  }

  // ============================================================================
  // EDUCATOR SIGN-OFF BLOCK
  // ============================================================================
  flow.ensureSpace(48);
  flow.y -= 10;
  const preparedBy = report.teacherComments?.updatedBy || educatorName;
  drawTextRuns(flow.page, `Prepared by: ${preparedBy}`, {
    x: MARGIN_X,
    y: flow.y - 12,
    size: 9.5,
    weight: 'medium',
    color: COLOR_INK,
    fonts,
  });
  drawTextRuns(flow.page, `Date: ${formatDateReadable(report.generatedAt, tz)}`, {
    x: MARGIN_X,
    y: flow.y - 26,
    size: 9,
    weight: 'regular',
    color: COLOR_INK_2,
    fonts,
  });

  const sigLabelX = MARGIN_X + 255;
  drawTextRuns(flow.page, 'Educator signature:', {
    x: sigLabelX,
    y: flow.y - 12,
    size: 9.5,
    weight: 'medium',
    color: COLOR_INK_2,
    fonts,
  });
  flow.page.drawLine({
    start: { x: sigLabelX + 96, y: flow.y - 14 },
    end: { x: PAGE_WIDTH - MARGIN_X, y: flow.y - 14 },
    thickness: 0.8,
    color: COLOR_INK_3,
  });

  // ============================================================================
  // PAGE FOOTERS & PAGE NUMBERS (ALL PAGES)
  // ============================================================================
  const totalPages = flow.pages.length;
  flow.pages.forEach((p, idx) => {
    p.drawLine({
      start: { x: MARGIN_X, y: 36 },
      end: { x: PAGE_WIDTH - MARGIN_X, y: 36 },
      thickness: 0.6,
      color: COLOR_SEP,
    });
    drawTextRuns(p, 'MindSpark - PPDK Universiti Sains Malaysia', {
      x: MARGIN_X,
      y: 22,
      size: 8.5,
      weight: 'regular',
      color: COLOR_INK_3,
      fonts,
    });
    drawTextRuns(p, `Page ${idx + 1} of ${totalPages}`, {
      x: PAGE_WIDTH - MARGIN_X,
      y: 22,
      size: 8.5,
      weight: 'medium',
      color: COLOR_INK_2,
      fonts,
      align: 'right',
      maxX: PAGE_WIDTH - MARGIN_X,
    });
  });

  applyAccessiblePdfMetadata(doc, {
    title: `MindSpark Progress Report - ${report.student.displayName}`,
    author: preparedBy,
    subject: `Student Progress Report (${periodText})`,
    keywords: ['MindSpark', 'PPDK USM', 'Student Progress Report'],
    bookmarks: flow.bookmarks,
  });

  return doc.save();
}
