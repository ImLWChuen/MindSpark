/**
 * server/src/service/progress_service/productionPdfGenerator.ts
 * Responsibility: Deterministic, print-ready A4 PDF generators using pdf-lib + Unicode fontkit
 * (ADR-0004):
 *  - Report A: Individual Learner Progress Report — structurally guaranteed EXACTLY 2 A4 pages.
 *  - Report B: Class / Cohort Teaching Report — enrollment, distributions, coverage, configurable
 *    A/B/C intervention groups with placement rationale, top bottlenecks, and reflection notes.
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { Readable } from 'node:stream';
import * as fontkit from 'fontkit';
import { PDFDocument, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import type { CohortTeachingReportData, IndividualTwoPageReportData } from '@shared/types/index.js';
import { MASTERY_STATUS_META } from '@shared/models/index.js';
import { applyAccessiblePdfMetadata, toPdfSafeText } from './weeklyPdfGenerator.js';

const require = createRequire(import.meta.url);

const PAGE_W = 595.28; // A4 portrait width (pt)
const PAGE_H = 841.89; // A4 portrait height (pt)
const MARGIN_X = 40;
const CONTENT_W = PAGE_W - MARGIN_X * 2;

const C_INK = rgb(0.09, 0.125, 0.2); // #172033
const C_MUTED = rgb(0.28, 0.33, 0.41); // #485569
const C_BLUE = rgb(0, 0.4, 0.8); // #0066CC
const C_PURPLE = rgb(0.29, 0.082, 0.294); // #4A154B (USM Purple)
const C_ORANGE = rgb(0.91, 0.424, 0); // #E86C00 (USM Orange)
const C_SURFACE = rgb(0.97, 0.98, 0.995);
const C_INFO = rgb(0.91, 0.976, 1.0); // #E8F9FF
const C_BORDER = rgb(0.81, 0.85, 0.9);
const C_GREEN = rgb(0.02, 0.59, 0.41); // #059669
const C_AMBER = rgb(0.85, 0.47, 0.02);
const C_WHITE = rgb(1, 1, 1);

const pdfLibFontkitAdapter = {
  create(buffer: Uint8Array) {
    const font = fontkit.create(Buffer.from(buffer));
    if ('createSubset' in font && typeof font.createSubset === 'function') {
      const orig = font.createSubset.bind(font);
      (font as unknown as { createSubset: () => unknown }).createSubset = () => {
        const subset = orig() as {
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

let cachedRegular: Uint8Array | null = null;
let cachedBold: Uint8Array | null = null;
let cachedFallback: Uint8Array | null = null;

function getFontBytes(kind: 'regular' | 'bold' | 'fallback'): Uint8Array {
  if (kind === 'regular') {
    if (!cachedRegular) {
      cachedRegular = fs.readFileSync(require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans.ttf'));
    }
    return cachedRegular;
  }
  if (kind === 'bold') {
    if (!cachedBold) {
      cachedBold = fs.readFileSync(require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf'));
    }
    return cachedBold;
  }
  if (!cachedFallback) {
    cachedFallback = fs.readFileSync(
      require.resolve('@fontsource/unifont/files/unifont-latin-400-normal.woff'),
    );
  }
  return cachedFallback;
}

interface FontBundle {
  regular: PDFFont;
  bold: PDFFont;
  fallback: PDFFont | null;
  regularChars: Set<number>;
  boldChars: Set<number>;
  fallbackChars: Set<number>;
}

async function embedFonts(doc: PDFDocument, samples: string[]): Promise<FontBundle> {
  doc.registerFontkit(
    pdfLibFontkitAdapter as unknown as Parameters<PDFDocument['registerFontkit']>[0],
  );
  const regular = await doc.embedFont(getFontBytes('regular'), { subset: true });
  const bold = await doc.embedFont(getFontBytes('bold'), { subset: true });
  const regularChars = new Set(regular.getCharacterSet());
  const boldChars = new Set(bold.getCharacterSet());

  let needFallback = false;
  outer: for (const sample of samples) {
    for (const ch of sample) {
      const cp = ch.codePointAt(0);
      if (cp !== undefined && cp > 0x20 && !regularChars.has(cp)) {
        needFallback = true;
        break outer;
      }
    }
  }

  let fallback: PDFFont | null = null;
  let fallbackChars = new Set<number>();
  if (needFallback) {
    fallback = await doc.embedFont(getFontBytes('fallback'), { subset: true });
    fallbackChars = new Set(fallback.getCharacterSet());
  }

  return { regular, bold, fallback, regularChars, boldChars, fallbackChars };
}

interface TextRun {
  text: string;
  font: PDFFont;
  rtl: boolean;
}

function isRtlCodePoint(cp: number): boolean {
  return (
    (cp >= 0x0590 && cp <= 0x05ff) || // Hebrew
    (cp >= 0x0600 && cp <= 0x06ff) || // Arabic
    (cp >= 0x0750 && cp <= 0x077f) || // Arabic Supplement
    (cp >= 0x08a0 && cp <= 0x08ff) || // Arabic Extended-A
    (cp >= 0xfb50 && cp <= 0xfdff) || // Arabic Presentation Forms-A
    (cp >= 0xfe70 && cp <= 0xfeff) // Arabic Presentation Forms-B
  );
}

function segmentTextIntoRuns(text: string, fonts: FontBundle, bold: boolean): TextRun[] {
  const primary = bold ? fonts.bold : fonts.regular;
  const primaryChars = bold ? fonts.boldChars : fonts.regularChars;
  const runs: TextRun[] = [];
  let currentFont: PDFFont = primary;
  let currentRtl = false;
  let currentText = '';

  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0x20;
    let chosenFont: PDFFont | null = null;
    if (cp <= 0x20 || primaryChars.has(cp)) {
      chosenFont = primary;
    } else if (fonts.fallback && fonts.fallbackChars.has(cp)) {
      chosenFont = fonts.fallback;
    } else if (fonts.regularChars.has(cp)) {
      chosenFont = fonts.regular;
    }
    if (!chosenFont) continue;

    const charRtl: boolean = cp <= 0x20 ? currentRtl : isRtlCodePoint(cp);
    if (currentText && (chosenFont !== currentFont || charRtl !== currentRtl)) {
      runs.push({
        text: currentRtl ? Array.from(currentText).reverse().join('') : currentText,
        font: currentFont,
        rtl: currentRtl,
      });
      currentText = ch;
      currentFont = chosenFont;
      currentRtl = charRtl;
    } else {
      if (!currentText) {
        currentFont = chosenFont;
        currentRtl = charRtl;
      }
      currentText += ch;
    }
  }

  if (currentText) {
    runs.push({
      text: currentRtl ? Array.from(currentText).reverse().join('') : currentText,
      font: currentFont,
      rtl: currentRtl,
    });
  }
  return runs;
}

function measureRunsWidth(runs: TextRun[], size: number): number {
  return runs.reduce((sum, run) => sum + run.font.widthOfTextAtSize(run.text, size), 0);
}

function drawSafeText(
  page: PDFPage,
  rawText: string,
  opts: {
    x: number;
    y: number;
    size: number;
    bold?: boolean;
    color?: ReturnType<typeof rgb>;
    fonts: FontBundle;
    maxWidth?: number;
  },
): void {
  const safe = toPdfSafeText(rawText);
  const bold = Boolean(opts.bold);
  const color = opts.color ?? C_INK;

  let text = safe;
  if (opts.maxWidth !== undefined) {
    const fullRuns = segmentTextIntoRuns(safe, opts.fonts, bold);
    if (measureRunsWidth(fullRuns, opts.size) > opts.maxWidth) {
      let fitted = '';
      for (const ch of safe) {
        const candidate = `${fitted}${ch}…`;
        if (
          measureRunsWidth(segmentTextIntoRuns(candidate, opts.fonts, bold), opts.size) >
          opts.maxWidth
        ) {
          break;
        }
        fitted += ch;
      }
      text = fitted ? `${fitted}…` : '…';
    }
  }

  const runs = segmentTextIntoRuns(text, opts.fonts, bold);
  let cursorX = opts.x;
  for (const run of runs) {
    page.drawText(run.text, {
      x: cursorX,
      y: opts.y,
      size: opts.size,
      font: run.font,
      color,
    });
    cursorX += run.font.widthOfTextAtSize(run.text, opts.size);
  }
}

function wrapLines(text: string, maxChars: number, maxLines: number): string[] {
  const words = toPdfSafeText(text).split(' ').filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const word of words) {
    const candidate = cur ? `${cur} ${word}` : word;
    if (candidate.length <= maxChars) {
      cur = candidate;
    } else {
      if (cur) lines.push(cur);
      cur = word.slice(0, maxChars);
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  return lines;
}

function formatLocalDate(iso: string, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone,
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

function drawFooter(
  page: PDFPage,
  fonts: FontBundle,
  pageNum: number,
  totalPages: number,
  tz: string,
) {
  page.drawLine({
    start: { x: MARGIN_X, y: 34 },
    end: { x: PAGE_W - MARGIN_X, y: 34 },
    thickness: 0.75,
    color: C_BORDER,
  });
  drawSafeText(page, `MindSpark — PPDK USM | Confidential Learner Record | Timezone: ${tz}`, {
    x: MARGIN_X,
    y: 20,
    size: 7.5,
    color: C_MUTED,
    fonts,
  });
  drawSafeText(page, `Page ${pageNum} of ${totalPages}`, {
    x: PAGE_W - MARGIN_X - 58,
    y: 20,
    size: 7.5,
    bold: true,
    color: C_MUTED,
    fonts,
  });
}

/**
 * Report A — Individual Learner Progress Report (EXACTLY 2 A4 pages).
 */
export async function generateIndividualTwoPagePdf(
  data: IndividualTwoPageReportData,
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`MindSpark Individual Progress Report — ${toPdfSafeText(data.displayName)}`);
  doc.setAuthor(toPdfSafeText(data.generatedByEducator));

  const samples = [
    data.schoolName,
    data.programmeName,
    data.displayName,
    data.generatedByEducator,
    ...data.strengthsInsights,
    ...data.skillMasteryTable.map((s) => `${s.domain} ${s.skill}`),
    ...data.educatorObservations.map((o) => `${o.text} ${o.educatorName ?? ''}`),
    ...data.homePracticeActivities.map((h) => `${h.title} ${h.description}`),
  ];
  const fonts = await embedFonts(doc, samples);

  // ============================ PAGE 1 ============================
  const p1 = doc.addPage([PAGE_W, PAGE_H]);

  // Header Banner
  p1.drawRectangle({ x: 0, y: PAGE_H - 86, width: PAGE_W, height: 86, color: C_PURPLE });
  p1.drawRectangle({ x: 0, y: PAGE_H - 90, width: PAGE_W, height: 4, color: C_ORANGE });
  drawSafeText(p1, data.schoolName, {
    x: MARGIN_X,
    y: PAGE_H - 30,
    size: 13,
    bold: true,
    color: C_WHITE,
    fonts,
    maxWidth: CONTENT_W,
  });
  drawSafeText(p1, 'Individual Learner Progress & Accommodation Report', {
    x: MARGIN_X,
    y: PAGE_H - 49,
    size: 10.5,
    color: C_INFO,
    fonts,
  });
  drawSafeText(
    p1,
    `Reporting Period: ${data.reportingPeriodLabel} | Generated: ${formatLocalDate(data.generatedAt, data.timeZone)}`,
    { x: MARGIN_X, y: PAGE_H - 68, size: 8.5, color: C_WHITE, fonts },
  );

  // Learner Metadata Card (two-line accommodations layout so no setting is truncated)
  let y = PAGE_H - 108;
  p1.drawRectangle({
    x: MARGIN_X,
    y: y - 90,
    width: CONTENT_W,
    height: 90,
    color: C_SURFACE,
    borderColor: C_BORDER,
    borderWidth: 1,
  });
  drawSafeText(p1, `Learner: ${data.displayName}`, {
    x: MARGIN_X + 12,
    y: y - 18,
    size: 11,
    bold: true,
    fonts,
    maxWidth: 260,
  });
  drawSafeText(p1, `Stage: ${data.developmentalTier}`, {
    x: MARGIN_X + 280,
    y: y - 18,
    size: 9,
    color: C_MUTED,
    fonts,
    maxWidth: 225,
  });
  drawSafeText(p1, `Programme: ${data.programmeName}`, {
    x: MARGIN_X + 12,
    y: y - 36,
    size: 8.5,
    fonts,
    maxWidth: 255,
  });
  drawSafeText(p1, `Generated By: ${data.generatedByEducator}`, {
    x: MARGIN_X + 280,
    y: y - 36,
    size: 9,
    fonts,
    maxWidth: 225,
  });
  const acc = data.activeSensoryAccommodations;
  const visualSummary = [
    acc.visual.theme === 'high_contrast'
      ? 'High-contrast display'
      : acc.visual.theme === 'dark_slate'
        ? 'Dark Slate calm display'
        : acc.visual.theme === 'soft_cream'
          ? 'Soft Cream low-glare display'
          : `${acc.visual.theme} colour-safe display`,
    `${acc.visual.fontFamily} text (${acc.visual.fontScale}x)`,
    acc.visual.reduceMotion ? 'Reduced motion' : 'Standard motion',
    acc.visual.focusMode ? 'Focus mode on' : 'Standard layout',
  ].join(' · ');
  const interactionSummary = [
    acc.audio.narrationVol > 0
      ? `Spoken narration enabled (${acc.audio.narrationVol}%)`
      : 'Visual-first instructions (narration muted)',
    acc.audio.toneProfile === 'mute' ? 'Chime tones muted' : 'Gentle audio chimes',
    acc.motor.inputMode === 'tap_only' ? 'Tap-only interaction' : 'Tap and optional drag',
    `${acc.motor.tapDebounceMs}ms tap guard`,
  ].join(' · ');

  drawSafeText(p1, `Visual Comfort: ${visualSummary}`, {
    x: MARGIN_X + 12,
    y: y - 56,
    size: 7.8,
    color: C_BLUE,
    fonts,
    maxWidth: CONTENT_W - 24,
  });
  drawSafeText(p1, `Audio & Interaction: ${interactionSummary}`, {
    x: MARGIN_X + 12,
    y: y - 72,
    size: 7.8,
    color: C_BLUE,
    fonts,
    maxWidth: CONTENT_W - 24,
  });

  // 3 Strengths-Based Insights
  y -= 108;
  drawSafeText(p1, 'Evidence-Based Strengths & Learning Highlights', {
    x: MARGIN_X,
    y,
    size: 10.5,
    bold: true,
    color: C_PURPLE,
    fonts,
  });
  y -= 10;

  for (let i = 0; i < 3; i += 1) {
    const insight = data.strengthsInsights[i] ?? '';
    const wrapped = wrapLines(insight, 88, 2);
    const boxH = 34;
    p1.drawRectangle({
      x: MARGIN_X,
      y: y - boxH,
      width: CONTENT_W,
      height: boxH,
      color: C_INFO,
      borderColor: C_BORDER,
      borderWidth: 0.6,
    });
    drawSafeText(p1, `${i + 1}.`, {
      x: MARGIN_X + 8,
      y: y - 14,
      size: 9,
      bold: true,
      color: C_BLUE,
      fonts,
    });
    wrapped.forEach((line, idx) => {
      drawSafeText(p1, line, {
        x: MARGIN_X + 24,
        y: y - 14 - idx * 12,
        size: 8.5,
        fonts,
        maxWidth: CONTENT_W - 32,
      });
    });
    y -= boxH + 6;
  }

  // Skill Mastery Table (bounded to max 10 rows so Page 1 NEVER overflows!)
  y -= 12;
  drawSafeText(p1, 'Curriculum Skill Mastery Overview', {
    x: MARGIN_X,
    y,
    size: 10.5,
    bold: true,
    color: C_PURPLE,
    fonts,
  });
  const mMin = data.thresholds?.masteredMinPct ?? 80;
  const dMin = data.thresholds?.developingMinPct ?? 50;
  const mSess = data.thresholds?.masteredMinSessions ?? 2;
  drawSafeText(
    p1,
    `Mastered: >=${mMin}% independent across >=${mSess} sessions | Developing: ${dMin}-${mMin - 1}% (or >=${mMin}% in <${mSess} sessions) | Emerging: <${dMin}%`,
    { x: MARGIN_X, y: y - 13, size: 7.5, color: C_MUTED, fonts, maxWidth: CONTENT_W },
  );
  y -= 26;

  // Table Header
  p1.drawRectangle({ x: MARGIN_X, y: y - 20, width: CONTENT_W, height: 20, color: C_BLUE });
  const cols = [
    { label: 'Domain / Skill', x: MARGIN_X + 6, w: 195 },
    { label: 'Sessions', x: MARGIN_X + 206, w: 48 },
    { label: 'Raw Acc.', x: MARGIN_X + 258, w: 54 },
    { label: 'Indep. %', x: MARGIN_X + 316, w: 54 },
    { label: 'Mastery Status', x: MARGIN_X + 374, w: 96 },
    { label: 'Trend', x: MARGIN_X + 474, w: 38 },
  ];
  for (const col of cols) {
    drawSafeText(p1, col.label, {
      x: col.x,
      y: y - 14,
      size: 8,
      bold: true,
      color: C_WHITE,
      fonts,
    });
  }
  y -= 20;

  const visibleSkills = data.skillMasteryTable.slice(0, 10);
  if (visibleSkills.length === 0) {
    p1.drawRectangle({
      x: MARGIN_X,
      y: y - 26,
      width: CONTENT_W,
      height: 26,
      color: C_SURFACE,
      borderColor: C_BORDER,
      borderWidth: 0.6,
    });
    drawSafeText(p1, 'No curriculum mastery attempts recorded during this reporting window.', {
      x: MARGIN_X + 10,
      y: y - 16,
      size: 8.5,
      color: C_MUTED,
      fonts,
    });
  } else {
    visibleSkills.forEach((cell, idx) => {
      const rowH = 25;
      p1.drawRectangle({
        x: MARGIN_X,
        y: y - rowH,
        width: CONTENT_W,
        height: rowH,
        color: idx % 2 === 0 ? C_WHITE : C_SURFACE,
        borderColor: C_BORDER,
        borderWidth: 0.5,
      });
      const meta = MASTERY_STATUS_META[cell.status];
      const statusColor =
        cell.status === 'MASTERED'
          ? C_GREEN
          : cell.status === 'DEVELOPING'
            ? C_BLUE
            : cell.status === 'EMERGING'
              ? C_AMBER
              : C_MUTED;
      const trendLabel = cell.trend === 'UP' ? 'Up' : cell.trend === 'DOWN' ? 'Down' : 'Flat';

      drawSafeText(p1, `${cell.domain}: ${cell.skill}`, {
        x: cols[0].x,
        y: y - 16,
        size: 8,
        fonts,
        maxWidth: cols[0].w,
      });
      drawSafeText(p1, String(cell.sessionsAttempted), {
        x: cols[1].x + 12,
        y: y - 16,
        size: 8,
        fonts,
      });
      drawSafeText(p1, cell.rawAccuracyPct === null ? '—' : `${cell.rawAccuracyPct.toFixed(0)}%`, {
        x: cols[2].x + 6,
        y: y - 16,
        size: 8,
        fonts,
      });
      drawSafeText(
        p1,
        cell.independentRatePct === null ? '—' : `${cell.independentRatePct.toFixed(0)}%`,
        { x: cols[3].x + 6, y: y - 16, size: 8, bold: true, fonts },
      );
      drawSafeText(p1, `${meta.symbol} ${meta.label}`, {
        x: cols[4].x,
        y: y - 16,
        size: 8,
        bold: true,
        color: statusColor,
        fonts,
        maxWidth: cols[4].w,
      });
      drawSafeText(p1, trendLabel, {
        x: cols[5].x,
        y: y - 16,
        size: 8,
        color: C_MUTED,
        fonts,
      });
      y -= rowH;
    });
  }

  drawFooter(p1, fonts, 1, 2, data.timeZone);

  // ============================ PAGE 2 ============================
  const p2 = doc.addPage([PAGE_W, PAGE_H]);

  p2.drawRectangle({ x: 0, y: PAGE_H - 54, width: PAGE_W, height: 54, color: C_PURPLE });
  drawSafeText(p2, `${data.displayName} — Learning Support, Regulation & Home Practice`, {
    x: MARGIN_X,
    y: PAGE_H - 28,
    size: 11.5,
    bold: true,
    color: C_WHITE,
    fonts,
    maxWidth: CONTENT_W,
  });
  drawSafeText(
    p2,
    'Non-clinical system interaction summary supporting strengths-based educator & family collaboration.',
    { x: MARGIN_X, y: PAGE_H - 44, size: 8, color: C_INFO, fonts },
  );

  let y2 = PAGE_H - 76;

  // Section 1: Prompt Dependency & Scaffolding Visual Bar Chart
  drawSafeText(p2, 'Prompt Dependency & Scaffolding Distribution', {
    x: MARGIN_X,
    y: y2,
    size: 10.5,
    bold: true,
    color: C_PURPLE,
    fonts,
  });
  y2 -= 18;

  const sc = data.scaffoldingBreakdown;
  const totalSc = Math.max(1, sc.independentCorrect + sc.hintAssistedCorrect + sc.guidedRetries);
  const barW = CONTENT_W;
  const indW = (sc.independentCorrect / totalSc) * barW;
  const hintW = (sc.hintAssistedCorrect / totalSc) * barW;
  const guidedW = Math.max(0, barW - indW - hintW);

  p2.drawRectangle({
    x: MARGIN_X,
    y: y2 - 18,
    width: barW,
    height: 18,
    color: C_SURFACE,
    borderColor: C_BORDER,
    borderWidth: 0.7,
  });
  if (sc.independentCorrect + sc.hintAssistedCorrect + sc.guidedRetries > 0) {
    if (indW > 0)
      p2.drawRectangle({ x: MARGIN_X, y: y2 - 18, width: indW, height: 18, color: C_GREEN });
    if (hintW > 0)
      p2.drawRectangle({ x: MARGIN_X + indW, y: y2 - 18, width: hintW, height: 18, color: C_BLUE });
    if (guidedW > 0)
      p2.drawRectangle({
        x: MARGIN_X + indW + hintW,
        y: y2 - 18,
        width: guidedW,
        height: 18,
        color: C_ORANGE,
      });
  }
  y2 -= 32;
  drawSafeText(
    p2,
    `Independent: ${sc.independentCorrect}  |  Hint-Assisted: ${sc.hintAssistedCorrect}  |  Guided Retries: ${sc.guidedRetries}  |  Prompt Dependency Ratio: ${sc.promptDependencyPct}%`,
    { x: MARGIN_X, y: y2, size: 8.5, fonts },
  );

  // Section 2: Optimal Learning Window + Calm Corner + Rapid-Tap / Stalled Comparison (2-col cards)
  y2 -= 24;
  const cardW = (CONTENT_W - 12) / 2;
  const cardH = 92;

  // Left card: Optimal Learning Window & Calm Corner
  p2.drawRectangle({
    x: MARGIN_X,
    y: y2 - cardH,
    width: cardW,
    height: cardH,
    color: C_SURFACE,
    borderColor: C_BORDER,
    borderWidth: 0.8,
  });
  drawSafeText(p2, 'Observed Optimal Learning Window', {
    x: MARGIN_X + 10,
    y: y2 - 16,
    size: 9,
    bold: true,
    color: C_BLUE,
    fonts,
  });
  const windowText = data.optimalLearningWindow.sufficientData
    ? `${data.optimalLearningWindow.label} (${data.optimalLearningWindow.independentRatePct}% indep., n=${data.optimalLearningWindow.sampleCount})`
    : data.optimalLearningWindow.label;
  wrapLines(windowText, 40, 2).forEach((ln, idx) => {
    drawSafeText(p2, ln, { x: MARGIN_X + 10, y: y2 - 31 - idx * 11, size: 8, fonts });
  });
  drawSafeText(p2, 'Calm Corner Self-Regulation', {
    x: MARGIN_X + 10,
    y: y2 - 60,
    size: 9,
    bold: true,
    color: C_BLUE,
    fonts,
  });
  drawSafeText(
    p2,
    data.calmCornerSummary.totalBreaks > 0
      ? `Recorded breaks: ${data.calmCornerSummary.selfInitiatedBreaks} self-initiated (${data.calmCornerSummary.totalBreaks} total) | Avg duration: ${data.calmCornerSummary.avgRecoverySeconds}s`
      : 'Recorded breaks: 0 (recorded usage only; does not indicate absence of support needs)',
    { x: MARGIN_X + 10, y: y2 - 76, size: 7.8, fonts, maxWidth: cardW - 16 },
  );

  // Right card: Interaction Pattern Comparison (Current vs Previous Period)
  const rx = MARGIN_X + cardW + 12;
  p2.drawRectangle({
    x: rx,
    y: y2 - cardH,
    width: cardW,
    height: cardH,
    color: C_SURFACE,
    borderColor: C_BORDER,
    borderWidth: 0.8,
  });
  drawSafeText(p2, 'Interaction Observation Comparison', {
    x: rx + 10,
    y: y2 - 16,
    size: 9,
    bold: true,
    color: C_BLUE,
    fonts,
  });
  drawSafeText(
    p2,
    `Rapid-tap events (>4 taps / 2s): Current ${data.interactionComparison.currentRapidTapCount} vs Previous ${data.interactionComparison.previousRapidTapCount}`,
    { x: rx + 10, y: y2 - 36, size: 8, fonts, maxWidth: cardW - 16 },
  );
  drawSafeText(
    p2,
    `Stalled / incomplete sessions: Current ${data.interactionComparison.currentStalledCount} vs Previous ${data.interactionComparison.previousStalledCount}`,
    { x: rx + 10, y: y2 - 54, size: 8, fonts, maxWidth: cardW - 16 },
  );
  drawSafeText(p2, 'Note: Observational telemetry only, not a diagnosis.', {
    x: rx + 10,
    y: y2 - 76,
    size: 7.5,
    color: C_MUTED,
    fonts,
    maxWidth: cardW - 16,
  });

  // Section 3: Educator Observations (max 3 entries)
  y2 -= cardH + 22;
  drawSafeText(p2, 'Educator Observations', {
    x: MARGIN_X,
    y: y2,
    size: 10.5,
    bold: true,
    color: C_PURPLE,
    fonts,
  });
  y2 -= 14;
  const obsList = data.educatorObservations.slice(0, 3);
  if (obsList.length === 0) {
    drawSafeText(p2, 'No written educator observations recorded in this period.', {
      x: MARGIN_X,
      y: y2 - 8,
      size: 8.5,
      color: C_MUTED,
      fonts,
    });
    y2 -= 26;
  } else {
    for (const obs of obsList) {
      p2.drawRectangle({
        x: MARGIN_X,
        y: y2 - 34,
        width: CONTENT_W,
        height: 34,
        color: C_SURFACE,
        borderColor: C_BORDER,
        borderWidth: 0.6,
      });
      drawSafeText(
        p2,
        `${formatLocalDate(obs.createdAt, data.timeZone)} · ${obs.assistanceLevel} · ${obs.educatorName ?? 'Educator'}`,
        { x: MARGIN_X + 8, y: y2 - 12, size: 7.8, bold: true, color: C_MUTED, fonts },
      );
      drawSafeText(p2, obs.text, {
        x: MARGIN_X + 8,
        y: y2 - 25,
        size: 8.2,
        fonts,
        maxWidth: CONTENT_W - 16,
      });
      y2 -= 40;
    }
  }

  // Section 4: Approved Home-Practice Activities (2–3 items)
  y2 -= 10;
  drawSafeText(p2, 'Recommended Home-Practice Activities (Approved PPDK Catalogue)', {
    x: MARGIN_X,
    y: y2,
    size: 10.5,
    bold: true,
    color: C_PURPLE,
    fonts,
  });
  y2 -= 14;
  const practices = data.homePracticeActivities.slice(0, 3);
  for (const act of practices) {
    p2.drawRectangle({
      x: MARGIN_X,
      y: y2 - 38,
      width: CONTENT_W,
      height: 38,
      color: C_INFO,
      borderColor: C_BORDER,
      borderWidth: 0.6,
    });
    drawSafeText(p2, `${act.title} (${act.domain} · ~${act.estimatedMinutes} min)`, {
      x: MARGIN_X + 8,
      y: y2 - 13,
      size: 8.5,
      bold: true,
      color: C_INK,
      fonts,
      maxWidth: CONTENT_W - 16,
    });
    drawSafeText(p2, act.description, {
      x: MARGIN_X + 8,
      y: y2 - 27,
      size: 7.8,
      color: C_MUTED,
      fonts,
      maxWidth: CONTENT_W - 16,
    });
    y2 -= 44;
  }

  // Section 5: Three Official Sign-Off Lines (fixed bottom region of Page 2)
  const sigY = 104;
  const sigW = (CONTENT_W - 24) / 3;
  const signers = [
    'Class Teacher Signature & Date',
    'Special Education Coordinator',
    'Parent / Guardian Signature',
  ];
  signers.forEach((label, idx) => {
    const sx = MARGIN_X + idx * (sigW + 12);
    p2.drawLine({
      start: { x: sx, y: sigY },
      end: { x: sx + sigW, y: sigY },
      thickness: 0.8,
      color: C_INK,
    });
    drawSafeText(p2, label, { x: sx, y: sigY - 14, size: 7.8, bold: true, color: C_MUTED, fonts });
  });

  drawFooter(p2, fonts, 2, 2, data.timeZone);

  applyAccessiblePdfMetadata(doc, {
    title: `MindSpark Individual Progress Report — ${data.displayName}`,
    author: data.generatedByEducator,
    subject: `${data.reportingPeriodLabel} (${data.timeZone})`,
    keywords: ['MindSpark', 'PPDK USM', 'Individual Progress Report'],
    lang: 'en-MY',
    bookmarks: [
      { title: '1. Overview & Strengths Insights', pageIndex: 0 },
      { title: '2. Skill Mastery & Goal Progress', pageIndex: 0 },
      { title: '3. Scaffolding, Regulation & Observations', pageIndex: 1 },
      { title: '4. Approved Home Practice & Sign-Off', pageIndex: 1 },
    ],
  });

  return doc.save();
}

/**
 * Report B — Class / Cohort Teaching Report PDF.
 */
export async function generateCohortTeachingPdf(
  data: CohortTeachingReportData,
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`MindSpark Cohort Teaching Report — ${toPdfSafeText(data.reportingPeriodLabel)}`);
  doc.setAuthor(toPdfSafeText(data.generatedByEducator));

  const samples = [
    data.schoolName,
    data.generatedByEducator,
    ...data.curriculumCoverage.map((m) => m.activityTitle),
    ...data.topBottlenecks.map((b) => b.activityTitle),
    ...data.interventionGroups.GROUP_A.map((l) => `${l.displayName} ${l.placementReason}`),
    ...data.interventionGroups.GROUP_B.map((l) => `${l.displayName} ${l.placementReason}`),
    ...data.interventionGroups.GROUP_C.map((l) => `${l.displayName} ${l.placementReason}`),
    ...data.educatorReflectionNotes,
  ];
  const fonts = await embedFonts(doc, samples);

  const p1 = doc.addPage([PAGE_W, PAGE_H]);
  p1.drawRectangle({ x: 0, y: PAGE_H - 80, width: PAGE_W, height: 80, color: C_PURPLE });
  p1.drawRectangle({ x: 0, y: PAGE_H - 84, width: PAGE_W, height: 4, color: C_ORANGE });
  drawSafeText(p1, `${data.schoolName} — Class & Cohort Teaching Report`, {
    x: MARGIN_X,
    y: PAGE_H - 30,
    size: 13,
    bold: true,
    color: C_WHITE,
    fonts,
    maxWidth: CONTENT_W,
  });
  drawSafeText(
    p1,
    `Period: ${data.reportingPeriodLabel} | Educator: ${data.generatedByEducator} | Generated: ${formatLocalDate(data.generatedAt, data.timeZone)}`,
    { x: MARGIN_X, y: PAGE_H - 52, size: 8.5, color: C_INFO, fonts, maxWidth: CONTENT_W },
  );

  // KPI strip
  let y = PAGE_H - 106;
  const kpis = [
    { label: 'Enrolled Learners', value: String(data.totalEnrolledLearners) },
    { label: 'Weekly Engagement', value: `${data.weeklyEngagementRatePct}%` },
    { label: 'Avg Session (min)', value: `${data.avgSessionDurationMinutes}` },
    { label: 'Lessons Completed', value: String(data.lessonsCompleted) },
    { label: 'Independence Rate', value: `${data.independenceRatePct}%` },
  ];
  const kw = (CONTENT_W - 24) / 5;
  kpis.forEach((k, idx) => {
    const kx = MARGIN_X + idx * (kw + 6);
    p1.drawRectangle({
      x: kx,
      y: y - 46,
      width: kw,
      height: 46,
      color: C_SURFACE,
      borderColor: C_BORDER,
      borderWidth: 0.8,
    });
    drawSafeText(p1, k.value, { x: kx + 8, y: y - 22, size: 13, bold: true, color: C_BLUE, fonts });
    drawSafeText(p1, k.label, {
      x: kx + 8,
      y: y - 38,
      size: 7.2,
      color: C_MUTED,
      fonts,
      maxWidth: kw - 10,
    });
  });

  // Tier & Sensory Distributions
  y -= 66;
  drawSafeText(p1, 'Developmental Tier & Sensory Accommodation Distribution', {
    x: MARGIN_X,
    y,
    size: 10.5,
    bold: true,
    color: C_PURPLE,
    fonts,
  });
  y -= 16;
  drawSafeText(
    p1,
    `Tiers — Kindergarten (4–6): ${data.tierDistribution.KINDERGARTEN}  |  Primary (7–12): ${data.tierDistribution.PRIMARY}  |  Teen (13–17): ${data.tierDistribution.TEEN}`,
    { x: MARGIN_X, y, size: 8.5, fonts },
  );
  y -= 15;
  const accLine =
    data.sensoryAccommodationDistribution.length > 0
      ? data.sensoryAccommodationDistribution
          .slice(0, 5)
          .map((a) => `${a.label}: ${a.count}`)
          .join('  |  ')
      : 'No active sensory accommodation profiles recorded.';
  drawSafeText(p1, `Accommodations — ${accLine}`, {
    x: MARGIN_X,
    y,
    size: 8,
    color: C_MUTED,
    fonts,
    maxWidth: CONTENT_W,
  });

  // Curriculum Coverage Table
  y -= 26;
  drawSafeText(p1, 'Curriculum Module Coverage & Independence', {
    x: MARGIN_X,
    y,
    size: 10.5,
    bold: true,
    color: C_PURPLE,
    fonts,
  });
  y -= 18;
  p1.drawRectangle({ x: MARGIN_X, y: y - 18, width: CONTENT_W, height: 18, color: C_BLUE });
  drawSafeText(p1, 'Module', {
    x: MARGIN_X + 6,
    y: y - 13,
    size: 8,
    bold: true,
    color: C_WHITE,
    fonts,
  });
  drawSafeText(p1, 'Domain', {
    x: MARGIN_X + 205,
    y: y - 13,
    size: 8,
    bold: true,
    color: C_WHITE,
    fonts,
  });
  drawSafeText(p1, 'Avg Acc.', {
    x: MARGIN_X + 305,
    y: y - 13,
    size: 8,
    bold: true,
    color: C_WHITE,
    fonts,
  });
  drawSafeText(p1, 'Indep. %', {
    x: MARGIN_X + 365,
    y: y - 13,
    size: 8,
    bold: true,
    color: C_WHITE,
    fonts,
  });
  drawSafeText(p1, 'Completion', {
    x: MARGIN_X + 430,
    y: y - 13,
    size: 8,
    bold: true,
    color: C_WHITE,
    fonts,
  });
  y -= 18;

  for (const mod of data.curriculumCoverage.slice(0, 8)) {
    p1.drawRectangle({
      x: MARGIN_X,
      y: y - 20,
      width: CONTENT_W,
      height: 20,
      color: C_WHITE,
      borderColor: C_BORDER,
      borderWidth: 0.5,
    });
    drawSafeText(p1, mod.activityTitle, {
      x: MARGIN_X + 6,
      y: y - 14,
      size: 8,
      fonts,
      maxWidth: 192,
    });
    drawSafeText(p1, mod.domain, {
      x: MARGIN_X + 205,
      y: y - 14,
      size: 8,
      color: C_MUTED,
      fonts,
      maxWidth: 94,
    });
    drawSafeText(p1, `${mod.averageAccuracyPct}%`, {
      x: MARGIN_X + 305,
      y: y - 14,
      size: 8,
      fonts,
    });
    drawSafeText(p1, `${mod.independentRatePct}%`, {
      x: MARGIN_X + 365,
      y: y - 14,
      size: 8,
      bold: true,
      fonts,
    });
    drawSafeText(p1, `${mod.completionPct}%`, { x: MARGIN_X + 430, y: y - 14, size: 8, fonts });
    y -= 20;
  }

  // Top Teaching Bottlenecks
  const bottleneckPct = data.thresholds?.bottleneckThresholdPct ?? 40;
  y -= 22;
  drawSafeText(p1, `Top Teaching Bottlenecks (>${bottleneckPct}% Class Hints or Retries)`, {
    x: MARGIN_X,
    y,
    size: 10.5,
    bold: true,
    color: C_PURPLE,
    fonts,
  });
  y -= 16;
  if (data.topBottlenecks.length === 0) {
    drawSafeText(
      p1,
      `No cards exceeded the ${bottleneckPct}% class hint/retry bottleneck threshold in this period.`,
      {
        x: MARGIN_X,
        y,
        size: 8.5,
        color: C_GREEN,
        fonts,
      },
    );
  } else {
    for (const b of data.topBottlenecks.slice(0, 3)) {
      drawSafeText(
        p1,
        `#${b.rank} ${b.activityTitle} (Card ${b.cardId}, ${b.domain}) — ${b.affectedClassPct}% of attempted learners (${b.affectedLearnersCount}/${b.totalLearnersAttempted}), avg ${b.avgRetries} retries`,
        { x: MARGIN_X, y, size: 8.2, fonts, maxWidth: CONTENT_W },
      );
      y -= 15;
    }
  }

  // Page 2+: Intervention Grouping (A/B/C) + Educator Reflection Notes with full pagination
  const pages: PDFPage[] = [p1];

  const startInterventionPage = (isContinuation: boolean): { page: PDFPage; cursorY: number } => {
    const pg = doc.addPage([PAGE_W, PAGE_H]);
    pages.push(pg);
    pg.drawRectangle({ x: 0, y: PAGE_H - 52, width: PAGE_W, height: 52, color: C_PURPLE });
    drawSafeText(
      pg,
      isContinuation
        ? 'Actionable Intervention Grouping & Educator Reflections (Continued)'
        : 'Actionable Intervention Grouping & Educator Reflections',
      {
        x: MARGIN_X,
        y: PAGE_H - 28,
        size: 11.5,
        bold: true,
        color: C_WHITE,
        fonts,
        maxWidth: CONTENT_W,
      },
    );
    drawSafeText(
      pg,
      `Thresholds: Group A >=${data.interventionThresholds.groupAMinIndependentPct}% | Group B ${data.interventionThresholds.groupBMinIndependentPct}-${data.interventionThresholds.groupAMinIndependentPct - 1}% | Group C <${data.interventionThresholds.groupBMinIndependentPct}% or high prompt/rapid-tap indicators`,
      { x: MARGIN_X, y: PAGE_H - 43, size: 7.5, color: C_INFO, fonts, maxWidth: CONTENT_W },
    );
    return { page: pg, cursorY: PAGE_H - 74 };
  };

  let { page: currentPage, cursorY: y2 } = startInterventionPage(false);

  const ensureSpace = (neededPt: number) => {
    if (y2 - neededPt < 56) {
      const next = startInterventionPage(true);
      currentPage = next.page;
      y2 = next.cursorY;
    }
  };

  const groups: Array<{
    title: string;
    color: ReturnType<typeof rgb>;
    items: CohortTeachingReportData['interventionGroups']['GROUP_A'];
  }> = [
    {
      title: `Group A — Extension Ready (${data.interventionGroups.GROUP_A.length})`,
      color: C_GREEN,
      items: data.interventionGroups.GROUP_A,
    },
    {
      title: `Group B — Guided Practice (${data.interventionGroups.GROUP_B.length})`,
      color: C_BLUE,
      items: data.interventionGroups.GROUP_B,
    },
    {
      title: `Group C — Targeted Support (${data.interventionGroups.GROUP_C.length})`,
      color: C_ORANGE,
      items: data.interventionGroups.GROUP_C,
    },
  ];

  const suppressSmallCohort = data.totalEnrolledLearners > 0 && data.totalEnrolledLearners < 3;
  if (suppressSmallCohort) {
    ensureSpace(32);
    drawSafeText(
      currentPage,
      'Individual intervention placement details are suppressed when fewer than 3 learners are enrolled to protect learner privacy.',
      { x: MARGIN_X, y: y2, size: 8.5, color: C_MUTED, fonts, maxWidth: CONTENT_W },
    );
    y2 -= 24;
  } else {
    for (const grp of groups) {
      ensureSpace(34);
      drawSafeText(currentPage, grp.title, {
        x: MARGIN_X,
        y: y2,
        size: 10,
        bold: true,
        color: grp.color,
        fonts,
      });
      y2 -= 14;
      if (grp.items.length === 0) {
        drawSafeText(currentPage, 'No learners placed in this group for the selected period.', {
          x: MARGIN_X + 8,
          y: y2,
          size: 8,
          color: C_MUTED,
          fonts,
        });
        y2 -= 18;
      } else if (grp.items.length === 1) {
        drawSafeText(
          currentPage,
          `1 learner meets criteria for this support tier (${grp.items[0].developmentalTier}).`,
          { x: MARGIN_X + 8, y: y2, size: 7.8, color: C_MUTED, fonts, maxWidth: CONTENT_W - 12 },
        );
        y2 -= 16;
      } else {
        for (const learner of grp.items) {
          ensureSpace(16);
          drawSafeText(
            currentPage,
            `• ${learner.displayName} (${learner.developmentalTier}) — ${learner.placementReason}`,
            { x: MARGIN_X + 8, y: y2, size: 7.8, fonts, maxWidth: CONTENT_W - 12 },
          );
          y2 -= 13;
        }
        y2 -= 8;
      }
    }
  }

  // Educator Reflection Notes (paginated cleanly without truncating learners)
  ensureSpace(40);
  y2 -= 6;
  drawSafeText(currentPage, 'Educator Reflection Notes', {
    x: MARGIN_X,
    y: y2,
    size: 10,
    bold: true,
    color: C_PURPLE,
    fonts,
  });
  y2 -= 14;
  if (data.educatorReflectionNotes.length === 0) {
    drawSafeText(currentPage, 'No cohort reflection notes entered yet.', {
      x: MARGIN_X,
      y: y2,
      size: 8.2,
      color: C_MUTED,
      fonts,
    });
  } else {
    for (const note of data.educatorReflectionNotes) {
      ensureSpace(16);
      drawSafeText(currentPage, `• ${note}`, {
        x: MARGIN_X,
        y: y2,
        size: 8,
        fonts,
        maxWidth: CONTENT_W,
      });
      y2 -= 14;
    }
  }

  pages.forEach((pg, index) => {
    drawFooter(pg, fonts, index + 1, pages.length, data.timeZone);
  });

  applyAccessiblePdfMetadata(doc, {
    title: `MindSpark Cohort Teaching Report — ${data.reportingPeriodLabel}`,
    author: data.generatedByEducator,
    subject: `${data.reportingPeriodLabel} (${data.timeZone})`,
    keywords: ['MindSpark', 'PPDK USM', 'Cohort Teaching Report'],
    lang: 'en-MY',
    bookmarks: [
      { title: '1. Cohort Overview & Curriculum Coverage', pageIndex: 0 },
      { title: '2. Intervention Grouping & Teaching Reflections', pageIndex: 1 },
    ],
  });

  return doc.save();
}
