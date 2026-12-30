/**
 * server/src/service/progress_service/studentReportPdf.ts
 * Responsibility: Single canonical A4 PDF generator for MindSpark Student Progress Reports.
 * Renders Page 1 (Overview, 4 Key Metrics, Skill Progress & Configured Thresholds) and Page 2+
 * (Independence & Assistance, Like-for-Like Historical Comparisons, Session History, Observations,
 * Teacher's Comments, Next Teaching Steps, and Educator Sign-off) using pdf-lib + Unicode fonts.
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
import type { StudentProgressReport } from '@shared/types/report.types.js';
import {
  DEFAULT_CLASSIFICATION_THRESHOLDS,
  formatPercentage,
  normalizeThresholds,
  weightedPct,
} from '@shared/utils/reportingMetrics.js';
import { config } from '@infra/configuration/index.js';

const require = createRequire(import.meta.url);

const PAGE_WIDTH = 595.28; // A4 portrait width (pt)
const PAGE_HEIGHT = 841.89; // A4 portrait height (pt)
const MARGIN_X = 40;
const MARGIN_TOP = 42;
const MARGIN_BOTTOM = 44;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2;

const COLOR_INK = rgb(0.06, 0.09, 0.16); // #0F172A
const COLOR_MUTED = rgb(0.28, 0.33, 0.41); // #475569
const COLOR_PRIMARY = rgb(0.145, 0.388, 0.922); // #2563EB
const COLOR_SOFT_BG = rgb(0.96, 0.975, 0.995);
const COLOR_CARD_BG = rgb(0.985, 0.99, 0.998);
const COLOR_BORDER = rgb(0.84, 0.88, 0.93);
const COLOR_BAR_BG = rgb(0.89, 0.92, 0.95);
const COLOR_SUCCESS = rgb(0.04, 0.52, 0.36);
const COLOR_AMBER = rgb(0.71, 0.42, 0.04);
const COLOR_WHITE = rgb(1, 1, 1);

const ASSISTANCE_LABEL: Record<string, string> = {
  INDEPENDENT: 'Independent',
  VERBAL_PROMPT: 'Verbal prompt',
  PHYSICAL_GUIDANCE: 'Gesture / light physical help',
  FULL_ASSISTANCE: 'Hand-over-hand',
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
 * Cleans control characters and normalizes whitespace while preserving Unicode scripts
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
    if (measureTextWidth(`${out}${ch}...`, fonts, size, bold) > maxWidth) break;
    out += ch;
  }
  return out ? `${out}...` : safe.slice(0, 1);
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

function formatDateTimeReadable(iso: string | undefined, timeZone = config.APP_TIMEZONE): string {
  if (!iso) return 'No Data';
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
    private readonly runningHeader: string,
  ) {
    this.page = this.addPage();
    this.y = PAGE_HEIGHT - MARGIN_TOP;
  }

  addPage(withRunningHeader = false): PDFPage {
    const p = this.doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    this.pages.push(p);
    this.page = p;
    this.y = PAGE_HEIGHT - MARGIN_TOP;
    if (withRunningHeader) {
      drawMultiFontText(p, this.runningHeader, {
        x: MARGIN_X,
        y: PAGE_HEIGHT - 24,
        size: 8.5,
        color: COLOR_MUTED,
        fonts: this.fonts,
      });
      p.drawLine({
        start: { x: MARGIN_X, y: PAGE_HEIGHT - 30 },
        end: { x: PAGE_WIDTH - MARGIN_X, y: PAGE_HEIGHT - 30 },
        thickness: 0.6,
        color: COLOR_BORDER,
      });
      this.y = PAGE_HEIGHT - 46;
    }
    return p;
  }

  ensureSpace(requiredHeight: number): void {
    if (this.y - requiredHeight < MARGIN_BOTTOM) {
      this.addPage(true);
    }
  }

  sectionHeading(title: string, subtitle?: string): void {
    this.ensureSpace(subtitle ? 38 : 26);
    drawMultiFontText(this.page, title, {
      x: MARGIN_X,
      y: this.y,
      size: 11.5,
      bold: true,
      color: COLOR_INK,
      fonts: this.fonts,
    });
    if (subtitle) {
      this.y -= 13;
      drawMultiFontText(this.page, subtitle, {
        x: MARGIN_X,
        y: this.y,
        size: 8.5,
        color: COLOR_MUTED,
        fonts: this.fonts,
      });
    }
    this.y -= 6;
    this.page.drawLine({
      start: { x: MARGIN_X, y: this.y },
      end: { x: PAGE_WIDTH - MARGIN_X, y: this.y },
      thickness: 0.8,
      color: COLOR_BORDER,
    });
    this.y -= 12;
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
    ...report.recentAttempts.flatMap((a) => [
      a.activityTitle,
      ...a.educatorNotes.map((n) => `${n.category ?? ''} ${n.text}`),
    ]),
  ];

  const doc = await PDFDocument.create();
  const fonts = await createEmbeddedFonts(doc, textSamples);
  const cursor = new PdfCursor(
    doc,
    fonts,
    `MindSpark Student Progress Report - ${report.student.displayName} (${periodText})`,
  );

  // Page 1 Header
  cursor.page.drawRectangle({
    x: MARGIN_X,
    y: cursor.y - 54,
    width: CONTENT_WIDTH,
    height: 60,
    color: COLOR_SOFT_BG,
    borderColor: COLOR_BORDER,
    borderWidth: 0.8,
  });

  drawMultiFontText(cursor.page, 'MindSpark', {
    x: MARGIN_X + 12,
    y: cursor.y - 16,
    size: 13,
    bold: true,
    color: COLOR_PRIMARY,
    fonts,
  });
  drawMultiFontText(cursor.page, 'PPDK Universiti Sains Malaysia', {
    x: MARGIN_X + 88,
    y: cursor.y - 16,
    size: 9,
    color: COLOR_MUTED,
    fonts,
  });
  drawMultiFontText(cursor.page, 'Student Progress Report', {
    x: MARGIN_X + 12,
    y: cursor.y - 34,
    size: 14,
    bold: true,
    color: COLOR_INK,
    fonts,
  });
  drawMultiFontText(cursor.page, `Report date: ${formatDateReadable(report.generatedAt, tz)}`, {
    x: PAGE_WIDTH - MARGIN_X - 150,
    y: cursor.y - 33,
    size: 8.5,
    color: COLOR_MUTED,
    fonts,
  });
  cursor.y -= 72;

  // Section A: Student Overview
  cursor.sectionHeading('Student overview', `Reporting period: ${periodText}`);
  const overviewLines = [
    `Learner: ${report.student.displayName} (Age ${report.student.ageGroup})`,
    `Educator: ${educatorName}`,
    `Recorded sessions: ${report.summary.sessionsCount}`,
    `Last recorded activity: ${formatDateTimeReadable(report.summary.lastSessionAt, tz)}`,
  ];
  cursor.page.drawRectangle({
    x: MARGIN_X,
    y: cursor.y - 44,
    width: CONTENT_WIDTH,
    height: 48,
    color: COLOR_CARD_BG,
    borderColor: COLOR_BORDER,
    borderWidth: 0.7,
  });
  drawMultiFontText(cursor.page, truncateToWidth(overviewLines[0], fonts, 9.5, true, 255), {
    x: MARGIN_X + 10,
    y: cursor.y - 14,
    size: 9.5,
    bold: true,
    color: COLOR_INK,
    fonts,
  });
  drawMultiFontText(cursor.page, truncateToWidth(overviewLines[1], fonts, 9, false, 235), {
    x: MARGIN_X + 270,
    y: cursor.y - 14,
    size: 9,
    color: COLOR_INK,
    fonts,
  });
  drawMultiFontText(cursor.page, overviewLines[2], {
    x: MARGIN_X + 10,
    y: cursor.y - 31,
    size: 9,
    color: COLOR_MUTED,
    fonts,
  });
  drawMultiFontText(cursor.page, truncateToWidth(overviewLines[3], fonts, 9, false, 235), {
    x: MARGIN_X + 270,
    y: cursor.y - 31,
    size: 9,
    color: COLOR_MUTED,
    fonts,
  });
  cursor.y -= 60;

  // 4 Summary Metrics Cards
  const completionPct = weightedPct(report.summary.completedAttempts, report.summary.totalAttempts);
  const accuracyPct =
    report.summary.weightedAccuracyPct ??
    weightedPct(report.summary.totalCorrect, report.summary.totalQuestions);
  const independencePct =
    report.summary.independentRatePct ?? report.independence?.independentRatePct;

  const kpis = [
    {
      label: 'Activities completed',
      value: `${report.summary.completedAttempts}/${report.summary.totalAttempts}`,
      sub:
        report.summary.totalAttempts > 0
          ? `${formatPercentage(completionPct)} completion`
          : 'No attempts in period',
    },
    {
      label: 'Classroom Mastery',
      value: report.sourceBreakdown
        ? report.sourceBreakdown.classroom.attempts > 0
          ? `${Math.round(report.sourceBreakdown.classroom.accuracy)}%`
          : 'No Data'
        : formatPercentage(accuracyPct, 'No Data'),
      sub: report.sourceBreakdown
        ? report.sourceBreakdown.home.attempts > 0
          ? `Home: ${Math.round(report.sourceBreakdown.home.accuracy)}% (${report.sourceBreakdown.home.attempts})`
          : 'Home: No Data'
        : report.summary.totalQuestions > 0
          ? `${report.summary.totalCorrect} of ${report.summary.totalQuestions} responses`
          : 'No scored responses',
    },
    {
      label: 'Independent rate',
      value: formatPercentage(independencePct, 'No Data'),
      sub:
        (report.independence?.knownAssistanceResponses ?? 0) > 0
          ? `${report.independence?.independentResponses ?? 0} of ${report.independence?.knownAssistanceResponses ?? 0} classified`
          : 'Assistance not classified',
    },
    {
      label: 'Observations',
      value: `${report.summary.notesCount}`,
      sub: 'Educator notes logged',
    },
  ];

  const cardGap = 8;
  const cardWidth = (CONTENT_WIDTH - cardGap * 3) / 4;
  kpis.forEach((kpi, idx) => {
    const x = MARGIN_X + idx * (cardWidth + cardGap);
    cursor.page.drawRectangle({
      x,
      y: cursor.y - 60,
      width: cardWidth,
      height: 60,
      color: COLOR_CARD_BG,
      borderColor: COLOR_BORDER,
      borderWidth: 0.7,
    });
    drawMultiFontText(cursor.page, kpi.label, {
      x: x + 8,
      y: cursor.y - 14,
      size: 8,
      color: COLOR_MUTED,
      fonts,
    });
    drawMultiFontText(cursor.page, kpi.value, {
      x: x + 8,
      y: cursor.y - 34,
      size: 14,
      bold: true,
      color: COLOR_INK,
      fonts,
    });
    drawMultiFontText(cursor.page, truncateToWidth(kpi.sub, fonts, 7.5, false, cardWidth - 16), {
      x: x + 8,
      y: cursor.y - 50,
      size: 7.5,
      color: COLOR_MUTED,
      fonts,
    });
  });
  cursor.y -= 76;

  // Section B: Learning Progress by Skill
  cursor.sectionHeading(
    'Learning progress by skill',
    `Rules: Consistent >= ${thresholds.consistentMinPct}%, Developing >= ${thresholds.developingMinPct}%, Minimum ${thresholds.minValidResponses} responses across ${thresholds.minDistinctSessions} sessions`,
  );

  const skills = report.skillProgress ?? [];
  if (skills.length === 0) {
    drawMultiFontText(cursor.page, 'No skill activity recorded in this reporting period.', {
      x: MARGIN_X,
      y: cursor.y,
      size: 9.5,
      color: COLOR_MUTED,
      fonts,
    });
    cursor.y -= 18;
  } else {
    for (const skill of skills) {
      cursor.ensureSpace(44);
      cursor.page.drawRectangle({
        x: MARGIN_X,
        y: cursor.y - 38,
        width: CONTENT_WIDTH,
        height: 40,
        color: COLOR_WHITE,
        borderColor: COLOR_BORDER,
        borderWidth: 0.6,
      });
      drawMultiFontText(cursor.page, truncateToWidth(skill.skillName, fonts, 9.5, true, 180), {
        x: MARGIN_X + 10,
        y: cursor.y - 13,
        size: 9.5,
        bold: true,
        color: COLOR_INK,
        fonts,
      });
      const scoreInfo =
        skill.totalQuestions > 0
          ? `${skill.totalCorrect}/${skill.totalQuestions} correct (${formatPercentage(skill.accuracyPct)}) - ${skill.sessionsCount} sessions`
          : 'No scored responses';
      drawMultiFontText(cursor.page, scoreInfo, {
        x: MARGIN_X + 10,
        y: cursor.y - 28,
        size: 8.2,
        color: COLOR_MUTED,
        fonts,
      });

      const badgeColor =
        skill.classification === 'CONSISTENT'
          ? COLOR_SUCCESS
          : skill.classification === 'DEVELOPING'
            ? COLOR_PRIMARY
            : skill.classification === 'EMERGING'
              ? COLOR_AMBER
              : COLOR_MUTED;
      drawMultiFontText(cursor.page, skill.classificationLabel, {
        x: MARGIN_X + 340,
        y: cursor.y - 13,
        size: 8.5,
        bold: true,
        color: badgeColor,
        fonts,
      });
      drawMultiFontText(cursor.page, truncateToWidth(skill.evidenceNote, fonts, 7.5, false, 165), {
        x: MARGIN_X + 340,
        y: cursor.y - 28,
        size: 7.5,
        color: COLOR_MUTED,
        fonts,
      });

      // Subtle accuracy bar on Page 1
      const barWidth = 110;
      const barX = MARGIN_X + 215;
      const barY = cursor.y - 22;
      cursor.page.drawRectangle({
        x: barX,
        y: barY,
        width: barWidth,
        height: 6,
        color: COLOR_BAR_BG,
      });
      if (skill.accuracyPct !== null) {
        cursor.page.drawRectangle({
          x: barX,
          y: barY,
          width: Math.max(2, (barWidth * Math.min(100, skill.accuracyPct)) / 100),
          height: 6,
          color: badgeColor,
        });
      }

      cursor.y -= 44;
    }
  }

  // Page 2+: Independence, Historical Comparison, History, Observations & Comments
  cursor.addPage(true);
  const page2Index = cursor.pages.length - 1;

  // Section C: Independence & Assistance
  cursor.sectionHeading(
    'Independence and assistance',
    'Correctness is reported separately from assistance so prompted responses are clear',
  );
  const ind = report.independence;
  const assistanceRows = [
    [
      `Independent responses: ${ind?.independentResponses ?? 0}`,
      `Verbal prompts: ${ind?.verbalPromptResponses ?? 0}`,
      `Visual prompts: ${ind?.visualPromptResponses ?? 0}`,
    ],
    [
      `Gesture / physical: ${(ind?.gestureAssistanceResponses ?? 0) + (ind?.physicalAssistanceResponses ?? 0)}`,
      `Guided / retries: ${ind?.guidedRetryResponses ?? 0} (${ind?.totalRetries ?? 0} retries)`,
      `Unrecorded assistance: ${ind?.missingAssistanceResponses ?? 0}`,
    ],
  ];
  cursor.page.drawRectangle({
    x: MARGIN_X,
    y: cursor.y - 42,
    width: CONTENT_WIDTH,
    height: 44,
    color: COLOR_CARD_BG,
    borderColor: COLOR_BORDER,
    borderWidth: 0.7,
  });
  assistanceRows.forEach((rowItems, rowIdx) => {
    const rowY = cursor.y - (rowIdx === 0 ? 15 : 32);
    rowItems.forEach((item, colIdx) => {
      drawMultiFontText(cursor.page, item, {
        x: MARGIN_X + 10 + colIdx * 168,
        y: rowY,
        size: 8.5,
        color: COLOR_INK,
        fonts,
      });
    });
  });
  cursor.y -= 58;

  // Like-for-like historical comparison
  const comparisons = report.historicalComparisons ?? [];
  if (comparisons.length > 0) {
    cursor.sectionHeading(
      'Activity comparison (same activity and difficulty)',
      'Tracks change only across matching activities and difficulty levels',
    );
    for (const group of comparisons.slice(0, 6)) {
      cursor.ensureSpace(22);
      const changeText =
        group.completedCount >= 2
          ? `${group.firstAccuracyPct}% to ${group.latestAccuracyPct}% (${group.accuracyDeltaPts >= 0 ? '+' : ''}${group.accuracyDeltaPts} pts across ${group.completedCount} completed)`
          : `${group.latestAccuracyPct}% (1 completed session, need 2 to compare)`;
      drawMultiFontText(
        cursor.page,
        truncateToWidth(`${group.activityTitle} (${group.difficulty})`, fonts, 8.8, true, 235),
        {
          x: MARGIN_X,
          y: cursor.y,
          size: 8.8,
          bold: true,
          color: COLOR_INK,
          fonts,
        },
      );
      drawMultiFontText(cursor.page, truncateToWidth(changeText, fonts, 8.5, false, 260), {
        x: MARGIN_X + 245,
        y: cursor.y,
        size: 8.5,
        color: COLOR_MUTED,
        fonts,
      });
      cursor.y -= 16;
    }
    cursor.y -= 8;
  }

  // Section D: Compact Learning History
  cursor.sectionHeading('Session and activity history');
  if (report.recentAttempts.length === 0) {
    drawMultiFontText(cursor.page, 'No learning sessions recorded in this period.', {
      x: MARGIN_X,
      y: cursor.y,
      size: 9,
      color: COLOR_MUTED,
      fonts,
    });
    cursor.y -= 18;
  } else {
    for (const attempt of report.recentAttempts.slice(0, 12)) {
      cursor.ensureSpace(18);
      const dateStr = formatDateReadable(attempt.startedAt, tz);
      const scoreStr =
        attempt.totalQuestions > 0
          ? `${attempt.correctCount}/${attempt.totalQuestions} (${Math.round(attempt.accuracy)}%)`
          : 'No score';
      drawMultiFontText(cursor.page, dateStr, {
        x: MARGIN_X,
        y: cursor.y,
        size: 8.2,
        color: COLOR_MUTED,
        fonts,
      });
      drawMultiFontText(
        cursor.page,
        truncateToWidth(`${attempt.activityTitle} (${attempt.difficulty})`, fonts, 8.5, true, 210),
        {
          x: MARGIN_X + 78,
          y: cursor.y,
          size: 8.5,
          bold: true,
          color: COLOR_INK,
          fonts,
        },
      );
      drawMultiFontText(cursor.page, scoreStr, {
        x: MARGIN_X + 300,
        y: cursor.y,
        size: 8.2,
        color: COLOR_INK,
        fonts,
      });
      drawMultiFontText(
        cursor.page,
        `${attempt.status === 'COMPLETED' ? 'Completed' : 'Stopped early'} - ${attempt.retries} retries`,
        {
          x: MARGIN_X + 395,
          y: cursor.y,
          size: 8,
          color: COLOR_MUTED,
          fonts,
        },
      );
      cursor.y -= 15;
    }
    cursor.y -= 10;
  }

  // Section E: Teacher Observations & Comments
  cursor.sectionHeading('Teacher observations and comments');
  const allNotes = report.recentAttempts.flatMap((a) =>
    a.educatorNotes.map((n) => ({ ...n, activityTitle: a.activityTitle })),
  );
  if (allNotes.length === 0) {
    drawMultiFontText(cursor.page, 'No session observations recorded in this period.', {
      x: MARGIN_X,
      y: cursor.y,
      size: 8.8,
      color: COLOR_MUTED,
      fonts,
    });
    cursor.y -= 18;
  } else {
    for (const note of allNotes.slice(0, 8)) {
      const catPrefix = note.category ? `[${note.category}] ` : '';
      const assist = ASSISTANCE_LABEL[note.assistanceLevel] ?? note.assistanceLevel;
      const lines = wrapText(
        `${catPrefix}${assist} (${note.activityTitle}): ${note.text}`,
        fonts,
        8.4,
        false,
        CONTENT_WIDTH - 12,
      );
      cursor.ensureSpace(lines.length * 11 + 8);
      for (const line of lines) {
        drawMultiFontText(cursor.page, line, {
          x: MARGIN_X + 4,
          y: cursor.y,
          size: 8.4,
          color: COLOR_INK,
          fonts,
        });
        cursor.y -= 11;
      }
      cursor.y -= 4;
    }
    cursor.y -= 6;
  }

  const commentBlocks = [
    {
      heading: "Teacher's comments",
      body: report.teacherComments?.comments?.trim() || 'No teacher comments recorded.',
    },
    {
      heading: 'Next teaching steps',
      body: report.teacherComments?.nextTeachingSteps?.trim() || 'No next teaching steps recorded.',
    },
  ];

  for (const block of commentBlocks) {
    const wrapped = wrapText(block.body, fonts, 8.8, false, CONTENT_WIDTH - 16);
    const boxHeight = Math.max(30, wrapped.length * 12 + 22);
    cursor.ensureSpace(boxHeight + 10);
    cursor.page.drawRectangle({
      x: MARGIN_X,
      y: cursor.y - boxHeight,
      width: CONTENT_WIDTH,
      height: boxHeight,
      color: COLOR_CARD_BG,
      borderColor: COLOR_BORDER,
      borderWidth: 0.7,
    });
    drawMultiFontText(cursor.page, block.heading, {
      x: MARGIN_X + 8,
      y: cursor.y - 13,
      size: 8.8,
      bold: true,
      color: COLOR_INK,
      fonts,
    });
    let textY = cursor.y - 26;
    for (const line of wrapped) {
      drawMultiFontText(cursor.page, line, {
        x: MARGIN_X + 8,
        y: textY,
        size: 8.6,
        color: COLOR_INK,
        fonts,
      });
      textY -= 12;
    }
    cursor.y -= boxHeight + 10;
  }

  // Sign-off footer
  cursor.ensureSpace(34);
  const preparedBy = report.teacherComments?.updatedBy || educatorName;
  drawMultiFontText(cursor.page, `Prepared by: ${preparedBy}`, {
    x: MARGIN_X,
    y: cursor.y - 10,
    size: 8.8,
    color: COLOR_INK,
    fonts,
  });
  drawMultiFontText(cursor.page, 'Educator signature: ______________________________', {
    x: MARGIN_X + 240,
    y: cursor.y - 10,
    size: 8.8,
    color: COLOR_MUTED,
    fonts,
  });

  // Page numbers
  const totalPages = cursor.pages.length;
  cursor.pages.forEach((p, idx) => {
    drawMultiFontText(p, `Page ${idx + 1} of ${totalPages}`, {
      x: PAGE_WIDTH - MARGIN_X - 65,
      y: 22,
      size: 8,
      color: COLOR_MUTED,
      fonts,
    });
  });

  applyAccessiblePdfMetadata(doc, {
    title: `MindSpark Progress Report - ${report.student.displayName}`,
    author: preparedBy,
    subject: `Student Progress Report (${periodText})`,
    keywords: ['MindSpark', 'PPDK USM', 'Student Progress Report'],
    bookmarks: [
      { title: 'Student Overview & Learning Progress', pageIndex: 0 },
      { title: 'Independence, History & Teacher Comments', pageIndex: page2Index },
    ],
  });

  return doc.save();
}
