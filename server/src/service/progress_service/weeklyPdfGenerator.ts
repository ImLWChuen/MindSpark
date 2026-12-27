/**
 * server/src/service/progress_service/weeklyPdfGenerator.ts
 * Responsibility: Lightweight, Vercel-compatible server-side PDF generation for
 * single-learner weekly reports and consolidated educator weekly summaries using pdf-lib
 * with embedded Unicode fonts (DejaVu Sans + lazy GNU Unifont BMP fallback for CJK/Tamil/Arabic).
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
  rgb,
  type PDFFont,
  type PDFPage,
} from 'pdf-lib';
import type {
  ProgressOverviewResponse,
  StudentProgressReport,
} from '@shared/types/report.types.js';
import { STICKER_CATALOG } from '@shared/models/stickerCatalog.js';
import {
  summarizeStudentAccommodations,
  weightedRoundedPct,
} from '@shared/utils/reportingMetrics.js';
import { config } from '@infra/configuration/index.js';

const require = createRequire(import.meta.url);

const PAGE_WIDTH = 595.28; // A4 portrait width (pt)
const PAGE_HEIGHT = 841.89; // A4 portrait height (pt)
const MARGIN_X = 44;
const MARGIN_TOP = 46;
const MARGIN_BOTTOM = 48;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2;

const COLOR_INK = rgb(0.09, 0.125, 0.2); // #172033
const COLOR_MUTED = rgb(0.28, 0.33, 0.41); // #485569
const COLOR_PRIMARY = rgb(0, 0.4, 0.8); // #0066cc
const COLOR_SOFT_BG = rgb(0.94, 0.965, 0.995);
const COLOR_BORDER = rgb(0.82, 0.86, 0.91);
const COLOR_BAR_BG = rgb(0.89, 0.91, 0.94);
const COLOR_SUCCESS = rgb(0.02, 0.59, 0.41);
const COLOR_WHITE = rgb(1, 1, 1);

const CATEGORY_LABEL: Record<string, string> = {
  LITERACY: 'Literacy',
  NUMERACY: 'Numeracy',
  VISUAL_MATCHING: 'Visual Matching',
};

const ASSISTANCE_LABEL: Record<string, string> = {
  INDEPENDENT: 'Independent',
  VERBAL_PROMPT: 'Verbal prompt',
  PHYSICAL_GUIDANCE: 'Gesture / light physical help',
  FULL_ASSISTANCE: 'Hand-over-hand',
};

// Bridge fontkit v3 `subset.encode()` to pdf-lib's `subset.encodeStream()` expectation.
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

let cachedDejaVuRegular: Uint8Array | null = null;
let cachedDejaVuBold: Uint8Array | null = null;
let cachedUnifontFallback: Uint8Array | null = null;

function loadFontBytes(kind: 'regular' | 'bold' | 'fallback'): Uint8Array {
  if (kind === 'regular') {
    if (!cachedDejaVuRegular) {
      cachedDejaVuRegular = fs.readFileSync(require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans.ttf'));
    }
    return cachedDejaVuRegular;
  }
  if (kind === 'bold') {
    if (!cachedDejaVuBold) {
      cachedDejaVuBold = fs.readFileSync(
        require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf'),
      );
    }
    return cachedDejaVuBold;
  }
  if (!cachedUnifontFallback) {
    cachedUnifontFallback = fs.readFileSync(
      require.resolve('@fontsource/unifont/files/unifont-latin-400-normal.woff'),
    );
  }
  return cachedUnifontFallback;
}

/**
 * Cleans control characters and normalizes whitespace while preserving all Unicode scripts
 * (Latin, Malay, Chinese, Tamil, Arabic/Jawi, diacritics, and standard punctuation).
 */
export function toPdfSafeText(input: string): string {
  let cleaned = '';
  for (const ch of input) {
    const cp = ch.codePointAt(0) ?? 0;
    const isDisallowedControl =
      (cp >= 0 && cp <= 8) || cp === 11 || cp === 12 || (cp >= 14 && cp <= 31) || cp === 127;
    if (!isDisallowedControl) {
      cleaned += ch;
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
  doc.setProducer('MindSpark Accessible PDF Engine (pdf-lib)');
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
  bold: PDFFont;
  fallback: PDFFont | null;
  regularChars: Set<number>;
  boldChars: Set<number>;
  fallbackChars: Set<number>;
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

  const regular = await doc.embedFont(loadFontBytes('regular'), { subset: true });
  const bold = await doc.embedFont(loadFontBytes('bold'), { subset: true });
  const regularChars = new Set(regular.getCharacterSet());
  const boldChars = new Set(bold.getCharacterSet());

  // Lazily embed Unifont BMP fallback only when document text contains characters outside DejaVu Sans
  // (e.g. Chinese / Tamil / Japanese / Korean / Thai / Indic scripts).
  let needsFallback = false;
  outer: for (const sample of allTextSamples) {
    for (const ch of sample) {
      const cp = ch.codePointAt(0);
      if (cp !== undefined && cp > 0x20 && !regularChars.has(cp)) {
        needsFallback = true;
        break outer;
      }
    }
  }

  let fallback: PDFFont | null = null;
  let fallbackChars = new Set<number>();
  if (needsFallback) {
    fallback = await doc.embedFont(loadFontBytes('fallback'), { subset: true });
    fallbackChars = new Set(fallback.getCharacterSet());
  }

  return { regular, bold, fallback, regularChars, boldChars, fallbackChars };
}

function segmentTextIntoRuns(text: string, fonts: EmbeddedFontBundle, bold: boolean): TextRun[] {
  const primaryFont = bold ? fonts.bold : fonts.regular;
  const primaryChars = bold ? fonts.boldChars : fonts.regularChars;
  const runs: TextRun[] = [];

  let currentFont: PDFFont = primaryFont;
  let currentText = '';

  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0x20;
    let chosenFont: PDFFont | null = null;
    let renderedChar = ch;

    if (cp <= 0x20 || primaryChars.has(cp)) {
      chosenFont = primaryFont;
    } else if (fonts.fallback && fonts.fallbackChars.has(cp)) {
      chosenFont = fonts.fallback;
    } else if (fonts.regularChars.has(cp)) {
      chosenFont = fonts.regular;
    } else {
      // Unsupported astral emoji/glyph outside BMP: render safe ASCII placeholder rather than crashing
      chosenFont = primaryFont;
      renderedChar = '';
    }

    if (!renderedChar) continue;

    if (chosenFont !== currentFont) {
      if (currentText) {
        runs.push({ text: currentText, font: currentFont });
      }
      currentFont = chosenFont;
      currentText = renderedChar;
    } else {
      currentText += renderedChar;
    }
  }

  if (currentText) {
    runs.push({ text: currentText, font: currentFont });
  }
  return runs;
}

function measureTextWidth(
  text: string,
  fonts: EmbeddedFontBundle,
  size: number,
  bold: boolean,
): number {
  const runs = segmentTextIntoRuns(text, fonts, bold);
  let total = 0;
  for (const run of runs) {
    total += run.font.widthOfTextAtSize(run.text, size);
  }
  return total;
}

function drawMultiFontText(
  page: PDFPage,
  text: string,
  options: {
    x: number;
    y: number;
    size: number;
    bold?: boolean;
    color: ReturnType<typeof rgb>;
    fonts: EmbeddedFontBundle;
  },
): void {
  const runs = segmentTextIntoRuns(toPdfSafeText(text), options.fonts, Boolean(options.bold));
  let cursorX = options.x;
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

function truncateToWidth(
  text: string,
  fonts: EmbeddedFontBundle,
  size: number,
  bold: boolean,
  maxWidth: number,
): string {
  const safe = toPdfSafeText(text);
  if (measureTextWidth(safe, fonts, size, bold) <= maxWidth) return safe;
  let out = '';
  for (const ch of safe) {
    if (measureTextWidth(`${out}${ch}…`, fonts, size, bold) > maxWidth) {
      break;
    }
    out += ch;
  }
  return out ? `${out}…` : safe.slice(0, 1);
}

function wrapText(
  text: string,
  fonts: EmbeddedFontBundle,
  size: number,
  bold: boolean,
  maxWidth: number,
): string[] {
  const safe = toPdfSafeText(text);
  if (!safe) return [];
  const words = safe.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (measureTextWidth(candidate, fonts, size, bold) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      // Break long tokens or spaceless CJK phrases cleanly by Unicode codepoint
      if (measureTextWidth(word, fonts, size, bold) > maxWidth) {
        let chunk = '';
        for (const ch of word) {
          if (measureTextWidth(chunk + ch, fonts, size, bold) <= maxWidth) {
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
  return lines;
}

function formatDateTimeReadable(iso: string, timeZone = config.APP_TIMEZONE): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  try {
    return dt.toLocaleString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone,
    });
  } catch {
    return dt.toISOString();
  }
}

class PdfCursor {
  public page: PDFPage;
  public y: number;
  public readonly pages: PDFPage[] = [];

  constructor(
    private readonly doc: PDFDocument,
    public readonly fonts: EmbeddedFontBundle,
  ) {
    this.page = this.addPage();
    this.y = PAGE_HEIGHT - MARGIN_TOP;
  }

  addPage(): PDFPage {
    const p = this.doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    this.pages.push(p);
    this.page = p;
    this.y = PAGE_HEIGHT - MARGIN_TOP;
    return p;
  }

  ensureSpace(requiredHeight: number): void {
    if (this.y - requiredHeight < MARGIN_BOTTOM) {
      this.addPage();
    }
  }

  drawText(
    text: string,
    options: {
      x: number;
      y: number;
      size: number;
      bold?: boolean;
      color?: ReturnType<typeof rgb>;
      page?: PDFPage;
    },
  ): void {
    drawMultiFontText(options.page ?? this.page, text, {
      x: options.x,
      y: options.y,
      size: options.size,
      bold: options.bold,
      color: options.color ?? COLOR_INK,
      fonts: this.fonts,
    });
  }

  measureWidth(text: string, size: number, bold = false): number {
    return measureTextWidth(toPdfSafeText(text), this.fonts, size, bold);
  }

  drawSectionTitle(title: string): void {
    this.ensureSpace(34);
    this.y -= 8;
    this.drawText(title, {
      x: MARGIN_X,
      y: this.y,
      size: 12.5,
      bold: true,
      color: COLOR_INK,
    });
    this.y -= 6;
    this.page.drawLine({
      start: { x: MARGIN_X, y: this.y },
      end: { x: PAGE_WIDTH - MARGIN_X, y: this.y },
      thickness: 0.75,
      color: COLOR_BORDER,
    });
    this.y -= 14;
  }

  drawWrapped(
    text: string,
    options: {
      x?: number;
      maxWidth?: number;
      size?: number;
      bold?: boolean;
      color?: ReturnType<typeof rgb>;
    } = {},
  ): void {
    const x = options.x ?? MARGIN_X;
    const maxWidth = options.maxWidth ?? CONTENT_WIDTH;
    const size = options.size ?? 9.5;
    const bold = Boolean(options.bold);
    const color = options.color ?? COLOR_INK;
    const lineHeight = size * 1.4;
    const lines = wrapText(text, this.fonts, size, bold, maxWidth);

    for (const line of lines) {
      this.ensureSpace(lineHeight + 2);
      this.drawText(line, { x, y: this.y, size, bold, color });
      this.y -= lineHeight;
    }
  }

  drawFooters(subtitle: string): void {
    const total = this.pages.length;
    const safeSub = truncateToWidth(subtitle, this.fonts, 8, false, CONTENT_WIDTH - 80);
    this.pages.forEach((p, idx) => {
      p.drawLine({
        start: { x: MARGIN_X, y: 34 },
        end: { x: PAGE_WIDTH - MARGIN_X, y: 34 },
        thickness: 0.5,
        color: COLOR_BORDER,
      });
      this.drawText(safeSub, {
        page: p,
        x: MARGIN_X,
        y: 20,
        size: 8,
        color: COLOR_MUTED,
      });
      const pageLabel = `Page ${idx + 1} of ${total}`;
      const w = this.measureWidth(pageLabel, 8, false);
      this.drawText(pageLabel, {
        page: p,
        x: PAGE_WIDTH - MARGIN_X - w,
        y: 20,
        size: 8,
        color: COLOR_MUTED,
      });
    });
  }
}

function drawBannerHeader(
  cursor: PdfCursor,
  title: string,
  subtitle: string,
  metaLines: string[],
): void {
  const headerHeight = 68 + metaLines.length * 13;
  cursor.page.drawRectangle({
    x: MARGIN_X,
    y: cursor.y - headerHeight,
    width: CONTENT_WIDTH,
    height: headerHeight,
    color: COLOR_SOFT_BG,
    borderColor: COLOR_BORDER,
    borderWidth: 1,
  });

  // Top accent bar
  cursor.page.drawRectangle({
    x: MARGIN_X,
    y: cursor.y - 5,
    width: CONTENT_WIDTH,
    height: 5,
    color: COLOR_PRIMARY,
  });

  cursor.drawText('MINDSPARK - PPDK USM', {
    x: MARGIN_X + 14,
    y: cursor.y - 22,
    size: 8.5,
    bold: true,
    color: COLOR_PRIMARY,
  });

  cursor.drawText(truncateToWidth(title, cursor.fonts, 15.5, true, CONTENT_WIDTH - 28), {
    x: MARGIN_X + 14,
    y: cursor.y - 40,
    size: 15.5,
    bold: true,
    color: COLOR_INK,
  });

  cursor.drawText(truncateToWidth(subtitle, cursor.fonts, 9.5, false, CONTENT_WIDTH - 28), {
    x: MARGIN_X + 14,
    y: cursor.y - 55,
    size: 9.5,
    color: COLOR_MUTED,
  });

  let metaY = cursor.y - 72;
  for (const line of metaLines) {
    cursor.drawText(truncateToWidth(line, cursor.fonts, 8.5, false, CONTENT_WIDTH - 28), {
      x: MARGIN_X + 14,
      y: metaY,
      size: 8.5,
      color: COLOR_INK,
    });
    metaY -= 13;
  }

  cursor.y -= headerHeight + 16;
}

function drawMetricBoxes(
  cursor: PdfCursor,
  boxes: Array<{ label: string; value: string; sub: string }>,
): void {
  const boxHeight = 56;
  cursor.ensureSpace(boxHeight + 12);
  const gap = 8;
  const boxWidth = (CONTENT_WIDTH - gap * (boxes.length - 1)) / boxes.length;

  boxes.forEach((box, idx) => {
    const x = MARGIN_X + idx * (boxWidth + gap);
    const yBottom = cursor.y - boxHeight;
    cursor.page.drawRectangle({
      x,
      y: yBottom,
      width: boxWidth,
      height: boxHeight,
      color: COLOR_WHITE,
      borderColor: COLOR_BORDER,
      borderWidth: 0.8,
    });

    cursor.drawText(box.label, {
      x: x + 8,
      y: cursor.y - 15,
      size: 7.5,
      bold: true,
      color: COLOR_MUTED,
    });
    cursor.drawText(box.value, {
      x: x + 8,
      y: cursor.y - 34,
      size: 15,
      bold: true,
      color: COLOR_INK,
    });
    const subLines = wrapText(box.sub, cursor.fonts, 7.2, false, boxWidth - 16);
    if (subLines[0]) {
      cursor.drawText(subLines[0], {
        x: x + 8,
        y: cursor.y - 47,
        size: 7.2,
        color: COLOR_MUTED,
      });
    }
  });

  cursor.y -= boxHeight + 14;
}

export async function generateStudentWeeklyPdf(
  report: StudentProgressReport,
  meta: { educatorName: string },
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();

  const narrative = report.narrativeSummary;
  const textSamples = [
    report.student.displayName,
    report.student.ageGroup ?? '',
    meta.educatorName,
    report.periodLabel ?? '',
    narrative?.strengths ?? '',
    narrative?.nextTeachingFocus ?? '',
    ...report.activities.map((a) => `${a.activityCode} ${a.activityTitle}`),
    ...(report.learningGoals ?? []).map((g) => `${g.title} ${g.domain} ${g.statusReason}`),
    ...report.recentAttempts.flatMap((att) =>
      att.educatorNotes.map((n) => `${n.educatorName ?? ''} ${n.text}`),
    ),
  ];

  const fonts = await createEmbeddedFonts(doc, textSamples);
  const cursor = new PdfCursor(doc, fonts);
  const bookmarks: Array<{ title: string; pageIndex: number }> = [];
  const addBookmark = (title: string) => {
    bookmarks.push({ title, pageIndex: Math.max(0, cursor.pages.length - 1) });
  };

  const tz = report.timeZone ?? config.APP_TIMEZONE;
  const periodText = report.periodLabel ?? report.week ?? report.range;
  const weightedAcc = weightedRoundedPct(
    report.summary.totalCorrect,
    report.summary.totalQuestions,
  );
  const completionPct = weightedRoundedPct(
    report.summary.completedAttempts,
    report.summary.totalAttempts,
  );
  const indKnown =
    report.summary.knownAssistanceCount ??
    report.assistanceBreakdown?.knownAssistanceResponses ??
    0;
  const indCount =
    report.summary.independentCount ?? report.assistanceBreakdown?.independentResponses ?? 0;
  const indPct = weightedRoundedPct(indCount, indKnown);

  addBookmark('Weekly Summary Overview');
  drawBannerHeader(
    cursor,
    `Weekly Learning Summary: ${report.student.displayName}`,
    `${periodText} (${tz})`,
    [
      `${report.student.ageGroup ? `Age Group: ${report.student.ageGroup}   |   ` : ''}Stage: ${report.student.developmentalTier ?? 'PRIMARY'}`,
      `Prepared by: ${meta.educatorName}   |   Generated: ${formatDateTimeReadable(report.generatedAt, tz)}`,
    ],
  );

  // 1. Weekly Summary (Concise 1-page-first metrics with explicit n/N denominators)
  cursor.drawSectionTitle('1. Weekly Summary');
  drawMetricBoxes(cursor, [
    {
      label: 'SESSIONS',
      value: String(report.summary.sessionsCount),
      sub: 'Distinct sessions',
    },
    {
      label: 'COMPLETED',
      value: `${report.summary.completedAttempts}/${report.summary.totalAttempts}`,
      sub: completionPct !== null ? `${completionPct}% completed` : 'No attempts',
    },
    {
      label: 'ACCURACY',
      value: weightedAcc !== null ? `${weightedAcc}%` : 'No Data',
      sub:
        report.summary.totalQuestions > 0
          ? `${report.summary.totalCorrect}/${report.summary.totalQuestions} correct`
          : 'No scored items',
    },
    {
      label: 'INDEPENDENT',
      value: indPct !== null ? `${indPct}%` : 'No Data',
      sub: indKnown > 0 ? `${indCount}/${indKnown} recorded` : 'No assistance log',
    },
    {
      label: 'OBSERVATIONS',
      value: String(report.summary.notesCount),
      sub: `${report.summary.totalRetries} retries total`,
    },
  ]);

  // 2. Learning Highlights & Next Focus
  addBookmark('Learning Highlights and Next Focus');
  cursor.drawSectionTitle('2. Learning Highlights & Next Teaching Focus');
  if (narrative) {
    cursor.drawWrapped(`Strengths: ${narrative.strengths}`, { size: 9 });
    cursor.drawWrapped(`Next Focus: ${narrative.nextTeachingFocus}`, {
      size: 9,
      bold: true,
      color: COLOR_PRIMARY,
    });
  } else {
    cursor.drawWrapped(
      report.summary.totalAttempts > 0
        ? `${report.student.displayName} completed ${report.summary.completedAttempts} of ${report.summary.totalAttempts} activities across ${report.summary.sessionsCount} distinct session(s) (${report.summary.totalCorrect}/${report.summary.totalQuestions} correct).`
        : 'No completed learning activities were recorded in this reporting window.',
      { size: 9 },
    );
  }
  cursor.y -= 4;

  // 3. Skill Domain & Goal Progress (concise overview, no full raw session log dump)
  addBookmark('Skill Category Progress');
  cursor.drawSectionTitle('3. Skill Category Progress');
  const categories = report.categories ?? [];
  const activeCategories = categories.filter((c) => c.attemptsCount > 0);
  if (activeCategories.length === 0) {
    cursor.drawWrapped('No skill category activity recorded for this period.', {
      color: COLOR_MUTED,
    });
  } else {
    for (const cat of activeCategories) {
      cursor.ensureSpace(26);
      const label = CATEGORY_LABEL[cat.category] ?? cat.category;
      const pct = weightedRoundedPct(cat.totalCorrect, cat.totalQuestions);
      const statsText =
        pct !== null
          ? `${pct}% (${cat.totalCorrect}/${cat.totalQuestions} correct, ${cat.completedCount}/${cat.attemptsCount} completed)`
          : `${cat.attemptsCount} started, 0 completed`;

      cursor.drawText(label, {
        x: MARGIN_X,
        y: cursor.y,
        size: 9.2,
        bold: true,
        color: COLOR_INK,
      });
      const statsWidth = cursor.measureWidth(statsText, 8.2, false);
      cursor.drawText(statsText, {
        x: PAGE_WIDTH - MARGIN_X - statsWidth,
        y: cursor.y,
        size: 8.2,
        color: COLOR_MUTED,
      });

      const barY = cursor.y - 9;
      cursor.page.drawRectangle({
        x: MARGIN_X,
        y: barY,
        width: CONTENT_WIDTH,
        height: 5.5,
        color: COLOR_BAR_BG,
      });
      if (pct !== null && pct > 0) {
        cursor.page.drawRectangle({
          x: MARGIN_X,
          y: barY,
          width: (CONTENT_WIDTH * Math.min(100, pct)) / 100,
          height: 5.5,
          color: pct >= 80 ? COLOR_SUCCESS : COLOR_PRIMARY,
        });
      }
      cursor.y -= 21;
    }
  }

  // 4. Key Observations & Motivation (Concise top notes + separated reward summary)
  addBookmark('Key Educator Observations');
  cursor.drawSectionTitle('4. Important Observations & Rewards');
  const notesWithAttempt = report.recentAttempts
    .flatMap((att) =>
      att.educatorNotes.map((n) => ({
        at: att.completedAt,
        activity: att.activityTitle,
        note: n,
      })),
    )
    .slice(0, 4);

  if (notesWithAttempt.length === 0) {
    cursor.drawWrapped('No written educator observations recorded for this week.', {
      size: 8.6,
      color: COLOR_MUTED,
    });
  } else {
    for (const item of notesWithAttempt) {
      const assist = ASSISTANCE_LABEL[item.note.assistanceLevel] ?? item.note.assistanceLevel;
      const author = item.note.educatorName ?? 'Educator';
      const detail = item.note.text ? `: ${item.note.text}` : '';
      cursor.drawWrapped(
        `${formatDateTimeReadable(item.at, tz)} - ${item.activity} [${assist}] (${author})${detail}`,
        { size: 8.4 },
      );
    }
  }

  cursor.y -= 4;
  const stickerNames = report.rewards.badges.map((code) => {
    const match = STICKER_CATALOG.find((s) => s.code === code);
    return match ? match.name : code;
  });
  cursor.drawWrapped(
    `Motivation & Stickers (not academic mastery): ${report.rewards.totalStars} star(s), ${report.rewards.totalPoints} pt(s)${stickerNames.length > 0 ? `, unlocked: ${stickerNames.join(', ')}` : ''}.`,
    { size: 8.5, color: COLOR_MUTED },
  );

  cursor.drawFooters(
    `MindSpark PPDK USM | Confidential Weekly Summary (${report.student.displayName})`,
  );
  applyAccessiblePdfMetadata(doc, {
    title: `MindSpark Weekly Summary - ${report.student.displayName}`,
    author: meta.educatorName,
    subject: periodText,
    keywords: ['MindSpark', 'PPDK USM', 'Weekly Progress Summary'],
    lang: 'en-MY',
    bookmarks,
  });
  return doc.save();
}

export async function generateEducatorWeeklySummaryPdf(
  overview: ProgressOverviewResponse,
  reports: StudentProgressReport[],
  meta: { educatorName: string },
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();

  const textSamples = [
    meta.educatorName,
    overview.periodLabel ?? '',
    ...overview.learners.map((l) => l.displayName),
  ];

  const fonts = await createEmbeddedFonts(doc, textSamples);
  const cursor = new PdfCursor(doc, fonts);
  const tz = overview.timeZone ?? config.APP_TIMEZONE;
  const periodText = overview.periodLabel ?? overview.week ?? overview.range;
  const totalCompleted =
    overview.totals?.completedAttempts ??
    overview.learners.reduce((sum, l) => sum + l.completedCount, 0);
  const totalAttempts =
    overview.totals?.totalAttempts ??
    overview.learners.reduce((sum, l) => sum + l.attemptsCount, 0);
  const activeWithAttempts =
    overview.totals?.activeLearnersCount ??
    overview.learners.filter((l) => l.attemptsCount > 0).length;
  const totalSessions =
    overview.totals?.sessionsCount ?? reports.reduce((sum, r) => sum + r.summary.sessionsCount, 0);
  const totalNotes =
    overview.totals?.observationsCount ?? reports.reduce((sum, r) => sum + r.summary.notesCount, 0);

  drawBannerHeader(cursor, 'Consolidated Weekly Educator Summary', `${periodText} (${tz})`, [
    `Educator: ${meta.educatorName}   |   Assigned Active Learners: ${overview.learners.length}`,
    `Generated: ${formatDateTimeReadable(overview.generatedAt, tz)}   |   Confidential Staff View`,
  ]);

  cursor.drawSectionTitle('1. Activity & Observation Overview');
  drawMetricBoxes(cursor, [
    {
      label: 'ACTIVE LEARNERS',
      value: `${activeWithAttempts}/${overview.learners.length}`,
      sub: 'With recorded sessions',
    },
    {
      label: 'SESSIONS RECORDED',
      value: String(totalSessions),
      sub: 'Distinct learning sessions',
    },
    {
      label: 'ACTIVITIES COMPLETED',
      value: `${totalCompleted}/${totalAttempts}`,
      sub:
        totalAttempts > 0
          ? `${weightedRoundedPct(totalCompleted, totalAttempts) ?? 0}% completion`
          : 'No started attempts',
    },
    {
      label: 'OBSERVATIONS',
      value: String(totalNotes),
      sub: 'Educator notes recorded',
    },
  ]);

  cursor.drawSectionTitle('2. Assigned Learner Summary (Alphabetical, Unranked)');
  if (overview.learners.length === 0) {
    cursor.drawWrapped('No active learners are currently assigned to your account.', {
      color: COLOR_MUTED,
    });
  } else {
    const drawTableHeaders = () => {
      cursor.ensureSpace(32);
      const cols = [
        MARGIN_X,
        MARGIN_X + 155,
        MARGIN_X + 215,
        MARGIN_X + 295,
        MARGIN_X + 390,
        MARGIN_X + 450,
      ];
      const headers = ['Learner', 'Sessions', 'Completed', 'Accuracy (n/N)', 'Notes', 'Unobserved'];
      headers.forEach((h, i) => {
        cursor.drawText(h, {
          x: cols[i],
          y: cursor.y,
          size: 8,
          bold: true,
          color: COLOR_MUTED,
        });
      });
      cursor.y -= 13;
      return cols;
    };

    let cols = drawTableHeaders();
    const reportByStudent = new Map(reports.map((r) => [r.student.id, r]));

    for (const learner of overview.learners) {
      if (cursor.y - 24 < MARGIN_BOTTOM) {
        cursor.addPage();
        cols = drawTableHeaders();
      }
      const rep = reportByStudent.get(learner.studentId);
      const sessionsCount = rep?.summary.sessionsCount ?? learner.sessionsCount ?? 0;
      const notes = rep?.summary.notesCount ?? learner.notesCount ?? 0;
      const totalCorrect = rep?.summary.totalCorrect ?? learner.totalCorrect ?? 0;
      const totalQuestions = rep?.summary.totalQuestions ?? learner.totalQuestions ?? 0;
      const weightedAcc = weightedRoundedPct(totalCorrect, totalQuestions);
      const accLabel =
        weightedAcc !== null
          ? `${weightedAcc}% (${totalCorrect}/${totalQuestions})`
          : learner.averageAccuracy !== null
            ? `${Math.round(learner.averageAccuracy)}%`
            : 'No Data';

      cursor.drawText(truncateToWidth(learner.displayName, cursor.fonts, 8.8, true, 148), {
        x: cols[0],
        y: cursor.y,
        size: 8.8,
        bold: true,
      });
      cursor.drawText(String(sessionsCount), { x: cols[1], y: cursor.y, size: 8.5 });
      cursor.drawText(`${learner.completedCount}/${learner.attemptsCount}`, {
        x: cols[2],
        y: cursor.y,
        size: 8.5,
      });
      cursor.drawText(accLabel, { x: cols[3], y: cursor.y, size: 8.5 });
      cursor.drawText(String(notes), { x: cols[4], y: cursor.y, size: 8.5 });
      cursor.drawText(String(learner.attemptsWithoutNotes), {
        x: cols[5],
        y: cursor.y,
        size: 8.5,
        color: learner.attemptsWithoutNotes > 0 ? COLOR_PRIMARY : COLOR_MUTED,
      });

      cursor.y -= 6;
      cursor.page.drawLine({
        start: { x: MARGIN_X, y: cursor.y },
        end: { x: PAGE_WIDTH - MARGIN_X, y: cursor.y },
        thickness: 0.4,
        color: COLOR_BORDER,
      });
      cursor.y -= 12;
    }
  }

  cursor.drawFooters(
    `MindSpark PPDK USM | Confidential Staff Weekly Summary (${meta.educatorName})`,
  );
  applyAccessiblePdfMetadata(doc, {
    title: `MindSpark Weekly Educator Summary - ${overview.week ?? overview.range}`,
    author: meta.educatorName,
    subject: periodText,
    keywords: ['MindSpark', 'PPDK USM', 'Weekly Educator Summary'],
    lang: 'en-MY',
    bookmarks: [
      { title: 'Activity & Observation Overview', pageIndex: 0 },
      { title: 'Assigned Learner Summary', pageIndex: 0 },
    ],
  });
  return doc.save();
}

export async function generateParentSummaryPdf(
  report: StudentProgressReport,
  meta: { educatorName: string; lang?: 'en' | 'ms' },
): Promise<Uint8Array> {
  const lang: 'en' | 'ms' = meta.lang === 'ms' ? 'ms' : 'en';
  const doc = await PDFDocument.create();

  const accommodations =
    report.accommodationsSummary ?? summarizeStudentAccommodations(report.student);
  const approvedPractice = (report.homePracticeRecommendations ?? []).filter(
    (h) => h.approvedForParents,
  );
  const goals = (report.learningGoals ?? []).filter((g) => g.parentSharingApproved);
  const narrative = report.narrativeSummary;

  const samples = [
    report.student.displayName,
    meta.educatorName,
    report.periodLabel ?? '',
    narrative?.strengths ?? '',
    narrative?.nextTeachingFocus ?? '',
    ...accommodations.map((a) => (lang === 'ms' ? a.labelMs : a.labelEn)),
    ...goals.map((g) => `${g.title} ${g.learningObjective}`),
    ...approvedPractice.map((h) => `${h.title} ${h.description}`),
  ];

  const fonts = await createEmbeddedFonts(doc, samples);
  const cursor = new PdfCursor(doc, fonts);
  const tz = report.timeZone ?? config.APP_TIMEZONE;
  const periodText = report.periodLabel ?? report.week ?? report.range;

  const t =
    lang === 'ms'
      ? {
          title: `Ringkasan Perkembangan Pelajar: ${report.student.displayName}`,
          subtitle: `${periodText} | Laporan untuk Ibu Bapa dan Penjaga`,
          meta1: `Pelajar: ${report.student.displayName}${report.student.ageGroup ? ` · Umur ${report.student.ageGroup}` : ''}`,
          meta2: `Disediakan oleh: ${meta.educatorName} · Dijana: ${formatDateTimeReadable(report.generatedAt, tz)}`,
          s1: '1. Pencapaian dan Kemajuan Semasa',
          s2: '2. Kemahiran yang Sedang Dibangunkan',
          s3: '3. Sokongan yang Membantu Pembelajaran',
          s4: '4. Aktiviti Amalan di Rumah (Disahkan Guru)',
          s5: '5. Langkah Seterusnya',
          pendingPractice:
            'Cadangan aktiviti di rumah sedang menunggu pengesahan guru sebelum dikongsi bersama keluarga.',
          noGoals: 'Matlamat pembelajaran individu sedang dikemas kini bersama guru.',
          footer: `MindSpark PPDK USM | Rekod Sulit Keluarga (${report.student.displayName})`,
        }
      : {
          title: `Family Progress Summary: ${report.student.displayName}`,
          subtitle: `${periodText} | Parent & Guardian Report`,
          meta1: `Learner: ${report.student.displayName}${report.student.ageGroup ? ` · Age ${report.student.ageGroup}` : ''}`,
          meta2: `Prepared by: ${meta.educatorName} · Generated: ${formatDateTimeReadable(report.generatedAt, tz)}`,
          s1: '1. What Your Child Can Do & Recent Achievements',
          s2: '2. Skills & Learning Goals in Progress',
          s3: '3. Supports That Help Learning',
          s4: '4. Practical Home Activities (Teacher Approved)',
          s5: '5. Encouraging Next Steps',
          pendingPractice:
            'Home practice recommendations are waiting for teacher approval before being shared with families.',
          noGoals: 'Individual learning goals are being updated with the classroom educator.',
          footer: `MindSpark PPDK USM | Confidential Family Summary (${report.student.displayName})`,
        };

  drawBannerHeader(cursor, t.title, t.subtitle, [t.meta1, t.meta2]);

  cursor.drawSectionTitle(t.s1);
  if (narrative) {
    cursor.drawWrapped(narrative.strengths, { size: 9.2 });
  } else {
    cursor.drawWrapped(
      lang === 'ms'
        ? `${report.student.displayName} telah menyempurnakan ${report.summary.completedAttempts} daripada ${report.summary.totalAttempts} aktiviti dalam ${report.summary.sessionsCount} sesi pembelajaran.`
        : `${report.student.displayName} completed ${report.summary.completedAttempts} of ${report.summary.totalAttempts} activities across ${report.summary.sessionsCount} learning session(s).`,
      { size: 9.2 },
    );
  }
  const starNote =
    lang === 'ms'
      ? `Ganjaran motivasi dalam tempoh ini: ${report.rewards.totalStars} bintang dan ${report.rewards.badges.length} pelekat.`
      : `Motivation milestones in this period: ${report.rewards.totalStars} star(s) and ${report.rewards.badges.length} sticker milestone(s).`;
  cursor.drawWrapped(starNote, { size: 8.6, color: COLOR_MUTED });

  cursor.drawSectionTitle(t.s2);
  if (goals.length > 0) {
    for (const goal of goals) {
      cursor.ensureSpace(30);
      cursor.drawWrapped(
        `${goal.title} (${goal.domain}) — ${goal.totalQuestions > 0 ? `${goal.totalCorrect}/${goal.totalQuestions} (${Math.round((goal.totalCorrect / goal.totalQuestions) * 100)}%)` : goal.statusReason}`,
        { size: 8.8, bold: true },
      );
      cursor.drawWrapped(goal.learningObjective, {
        x: MARGIN_X + 10,
        maxWidth: CONTENT_WIDTH - 10,
        size: 8.4,
        color: COLOR_MUTED,
      });
    }
  } else if ((report.skillDomains ?? []).length > 0) {
    for (const dom of report.skillDomains ?? []) {
      cursor.drawWrapped(
        `${dom.domainLabel}: ${dom.totalQuestions > 0 ? `${dom.totalCorrect}/${dom.totalQuestions}` : dom.trendNotice}`,
        { size: 8.8 },
      );
    }
  } else {
    cursor.drawWrapped(t.noGoals, { size: 8.8, color: COLOR_MUTED });
  }

  cursor.drawSectionTitle(t.s3);
  for (const acc of accommodations) {
    cursor.drawWrapped(`- ${lang === 'ms' ? acc.labelMs : acc.labelEn}`, { size: 8.8 });
  }

  cursor.drawSectionTitle(t.s4);
  if (approvedPractice.length === 0) {
    cursor.drawWrapped(t.pendingPractice, { size: 8.8, color: COLOR_MUTED });
  } else {
    for (const act of approvedPractice) {
      cursor.drawWrapped(
        `${act.title} (${act.skillPractised}, ~${act.estimatedMinutes} min) - ${act.description} Materials: ${act.materialsNeeded}. Adult support: ${act.adultSupportLevel}.`,
        { size: 8.6 },
      );
    }
  }

  cursor.drawSectionTitle(t.s5);
  cursor.drawWrapped(
    narrative?.nextTeachingFocus ??
      (lang === 'ms'
        ? 'Teruskan latihan pendek secara konsisten dengan persekitaran yang tenang.'
        : 'Continue short, predictable practice in a calm and encouraging environment.'),
    { size: 9, bold: true, color: COLOR_PRIMARY },
  );

  cursor.drawFooters(t.footer);
  applyAccessiblePdfMetadata(doc, {
    title: t.title,
    author: meta.educatorName,
    subject: periodText,
    keywords: ['MindSpark', 'PPDK USM', 'Family Progress Summary'],
    lang: lang === 'ms' ? 'ms-MY' : 'en-MY',
    bookmarks: [
      { title: t.s1, pageIndex: 0 },
      { title: t.s2, pageIndex: 0 },
      { title: t.s3, pageIndex: 0 },
      { title: t.s4, pageIndex: 0 },
      { title: t.s5, pageIndex: 0 },
    ],
  });
  return doc.save();
}
