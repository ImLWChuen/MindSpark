/**
 * server/src/service/progress_service/weeklyPdfGenerator.ts
 * Responsibility: Lightweight, Vercel-compatible server-side PDF generation for
 * single-learner weekly reports and consolidated educator weekly summaries using pdf-lib.
 */
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import type {
  ProgressOverviewResponse,
  StudentProgressReport,
} from '@shared/types/report.types.js';
import { STICKER_CATALOG } from '@shared/models/stickerCatalog.js';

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

/**
 * Normalizes arbitrary Unicode text (including emojis and typographic punctuation) into
 * clean WinAnsi-compatible text so standard PDF fonts never throw encoding errors.
 */
export function toPdfSafeText(input: string): string {
  return input
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2022|\u00B7/g, ' - ')
    .replace(/\u2026/g, '...')
    .replace(/\u2192/g, '->')
    .replace(/\u2605|\u2B50/g, '*')
    .replace(/\u2713/g, 'OK')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const safe = toPdfSafeText(text);
  if (!safe) return [];
  const words = safe.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      // Break extremely long tokens safely
      if (font.widthOfTextAtSize(word, size) > maxWidth) {
        let chunk = '';
        for (const ch of word) {
          if (font.widthOfTextAtSize(chunk + ch, size) <= maxWidth) {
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

function formatDateTimeReadable(iso: string, timeZone = 'Asia/Kuala_Lumpur'): string {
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
    public readonly fontRegular: PDFFont,
    public readonly fontBold: PDFFont,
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

  drawSectionTitle(title: string): void {
    this.ensureSpace(34);
    this.y -= 8;
    this.page.drawText(toPdfSafeText(title), {
      x: MARGIN_X,
      y: this.y,
      size: 12.5,
      font: this.fontBold,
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
    const font = options.bold ? this.fontBold : this.fontRegular;
    const color = options.color ?? COLOR_INK;
    const lineHeight = size * 1.4;
    const lines = wrapText(text, font, size, maxWidth);

    for (const line of lines) {
      this.ensureSpace(lineHeight + 2);
      this.page.drawText(line, { x, y: this.y, size, font, color });
      this.y -= lineHeight;
    }
  }

  drawFooters(subtitle: string): void {
    const total = this.pages.length;
    const safeSub = toPdfSafeText(subtitle);
    this.pages.forEach((p, idx) => {
      p.drawLine({
        start: { x: MARGIN_X, y: 34 },
        end: { x: PAGE_WIDTH - MARGIN_X, y: 34 },
        thickness: 0.5,
        color: COLOR_BORDER,
      });
      p.drawText(safeSub, {
        x: MARGIN_X,
        y: 20,
        size: 8,
        font: this.fontRegular,
        color: COLOR_MUTED,
      });
      const pageLabel = `Page ${idx + 1} of ${total}`;
      const w = this.fontRegular.widthOfTextAtSize(pageLabel, 8);
      p.drawText(pageLabel, {
        x: PAGE_WIDTH - MARGIN_X - w,
        y: 20,
        size: 8,
        font: this.fontRegular,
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

  cursor.page.drawText('MINDSPARK - PPDK USM', {
    x: MARGIN_X + 14,
    y: cursor.y - 22,
    size: 8.5,
    font: cursor.fontBold,
    color: COLOR_PRIMARY,
  });

  cursor.page.drawText(toPdfSafeText(title), {
    x: MARGIN_X + 14,
    y: cursor.y - 40,
    size: 16,
    font: cursor.fontBold,
    color: COLOR_INK,
  });

  cursor.page.drawText(toPdfSafeText(subtitle), {
    x: MARGIN_X + 14,
    y: cursor.y - 55,
    size: 9.5,
    font: cursor.fontRegular,
    color: COLOR_MUTED,
  });

  let metaY = cursor.y - 72;
  for (const line of metaLines) {
    cursor.page.drawText(toPdfSafeText(line), {
      x: MARGIN_X + 14,
      y: metaY,
      size: 8.5,
      font: cursor.fontRegular,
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

    cursor.page.drawText(toPdfSafeText(box.label), {
      x: x + 8,
      y: cursor.y - 15,
      size: 7.5,
      font: cursor.fontBold,
      color: COLOR_MUTED,
    });
    cursor.page.drawText(toPdfSafeText(box.value), {
      x: x + 8,
      y: cursor.y - 34,
      size: 15,
      font: cursor.fontBold,
      color: COLOR_INK,
    });
    const subLines = wrapText(box.sub, cursor.fontRegular, 7.2, boxWidth - 16);
    if (subLines[0]) {
      cursor.page.drawText(subLines[0], {
        x: x + 8,
        y: cursor.y - 47,
        size: 7.2,
        font: cursor.fontRegular,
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
  doc.setTitle(`MindSpark Weekly Progress Report - ${toPdfSafeText(report.student.displayName)}`);
  doc.setAuthor(toPdfSafeText(meta.educatorName));
  doc.setSubject(toPdfSafeText(report.periodLabel ?? report.week ?? report.range));
  doc.setCreator('MindSpark PPDK Digital Learning Platform');

  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const cursor = new PdfCursor(doc, fontRegular, fontBold);

  const tz = report.timeZone ?? 'Asia/Kuala_Lumpur';
  const periodText = report.periodLabel ?? report.week ?? report.range;
  const completionRate =
    report.summary.totalAttempts > 0
      ? Math.round((report.summary.completedAttempts / report.summary.totalAttempts) * 100)
      : 0;

  drawBannerHeader(
    cursor,
    `Weekly Progress Report: ${report.student.displayName}`,
    `${periodText} (${tz})`,
    [
      `Learner ID: ${report.student.id}${report.student.ageGroup ? `   |   Age Group: ${report.student.ageGroup}` : ''}`,
      `Prepared by: ${meta.educatorName}   |   Generated: ${formatDateTimeReadable(report.generatedAt, tz)}`,
    ],
  );

  // 1. Executive Summary
  cursor.drawSectionTitle('1. Executive Summary');
  drawMetricBoxes(cursor, [
    {
      label: 'COMPLETED',
      value: `${report.summary.completedAttempts}/${report.summary.totalAttempts}`,
      sub: `${completionRate}% completion rate`,
    },
    {
      label: 'AVG ACCURACY',
      value:
        report.summary.completedAttempts > 0
          ? `${Math.round(report.summary.averageAccuracy)}%`
          : '-',
      sub: `${report.summary.totalCorrect}/${report.summary.totalQuestions} correct`,
    },
    {
      label: 'SESSIONS',
      value: String(report.summary.sessionsCount),
      sub: `${report.summary.totalRetries} total retries`,
    },
    {
      label: 'REWARDS',
      value: `${report.rewards.totalStars} stars`,
      sub: `${report.rewards.totalPoints} pts, ${report.rewards.badges.length} stickers`,
    },
  ]);

  // 2. Skill Category Breakdown
  cursor.drawSectionTitle('2. Performance by Skill Category');
  const categories = report.categories ?? [];
  if (categories.length === 0) {
    cursor.drawWrapped('No skill category data recorded for this period.', { color: COLOR_MUTED });
  } else {
    for (const cat of categories) {
      cursor.ensureSpace(28);
      const label = CATEGORY_LABEL[cat.category] ?? cat.category;
      const pct = cat.completedCount > 0 ? Math.round(cat.averageAccuracy) : 0;
      const statsText =
        cat.completedCount > 0
          ? `${pct}% avg (${cat.totalCorrect}/${cat.totalQuestions} correct, ${cat.completedCount}/${cat.attemptsCount} completed)`
          : `${cat.attemptsCount} attempts (no completed activities)`;

      cursor.page.drawText(toPdfSafeText(label), {
        x: MARGIN_X,
        y: cursor.y,
        size: 9.5,
        font: fontBold,
        color: COLOR_INK,
      });
      const statsWidth = fontRegular.widthOfTextAtSize(toPdfSafeText(statsText), 8.5);
      cursor.page.drawText(toPdfSafeText(statsText), {
        x: PAGE_WIDTH - MARGIN_X - statsWidth,
        y: cursor.y,
        size: 8.5,
        font: fontRegular,
        color: COLOR_MUTED,
      });

      const barY = cursor.y - 10;
      cursor.page.drawRectangle({
        x: MARGIN_X,
        y: barY,
        width: CONTENT_WIDTH,
        height: 6,
        color: COLOR_BAR_BG,
      });
      if (pct > 0) {
        cursor.page.drawRectangle({
          x: MARGIN_X,
          y: barY,
          width: (CONTENT_WIDTH * Math.min(100, pct)) / 100,
          height: 6,
          color: pct >= 80 ? COLOR_SUCCESS : COLOR_PRIMARY,
        });
      }
      cursor.y -= 24;
    }
  }

  // 3. Performance by Activity
  cursor.drawSectionTitle('3. Activity Performance Breakdown');
  if (report.activities.length === 0) {
    cursor.drawWrapped('No learning activities were recorded during this reporting window.', {
      color: COLOR_MUTED,
    });
    cursor.y -= 6;
  } else {
    cursor.ensureSpace(22);
    const cols = [
      MARGIN_X,
      MARGIN_X + 195,
      MARGIN_X + 265,
      MARGIN_X + 345,
      MARGIN_X + 415,
      MARGIN_X + 465,
    ];
    const headers = ['Activity', 'Difficulty', 'Completed', 'Latest', 'Best', 'Trend'];
    headers.forEach((h, i) => {
      cursor.page.drawText(h, {
        x: cols[i],
        y: cursor.y,
        size: 8,
        font: fontBold,
        color: COLOR_MUTED,
      });
    });
    cursor.y -= 12;

    for (const act of report.activities) {
      cursor.ensureSpace(24);
      const actLabel = toPdfSafeText(`${act.activityCode} ${act.activityTitle}`).slice(0, 34);
      const trendStr =
        act.completedCount >= 2
          ? act.accuracyTrendDelta > 0
            ? `+${Math.round(act.accuracyTrendDelta)} pts`
            : act.accuracyTrendDelta < 0
              ? `${Math.round(act.accuracyTrendDelta)} pts`
              : '0 pts'
          : '-';

      cursor.page.drawText(actLabel, {
        x: cols[0],
        y: cursor.y,
        size: 8.5,
        font: fontBold,
        color: COLOR_INK,
      });
      cursor.page.drawText(act.difficulty, {
        x: cols[1],
        y: cursor.y,
        size: 8.5,
        font: fontRegular,
        color: COLOR_INK,
      });
      cursor.page.drawText(`${act.completedCount}/${act.attemptsCount}`, {
        x: cols[2],
        y: cursor.y,
        size: 8.5,
        font: fontRegular,
        color: COLOR_INK,
      });
      cursor.page.drawText(`${Math.round(act.latestAccuracy)}%`, {
        x: cols[3],
        y: cursor.y,
        size: 8.5,
        font: fontRegular,
        color: COLOR_INK,
      });
      cursor.page.drawText(act.completedCount > 0 ? `${Math.round(act.bestAccuracy)}%` : '-', {
        x: cols[4],
        y: cursor.y,
        size: 8.5,
        font: fontRegular,
        color: COLOR_INK,
      });
      cursor.page.drawText(trendStr, {
        x: cols[5],
        y: cursor.y,
        size: 8.5,
        font: fontRegular,
        color: COLOR_MUTED,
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

  // 4. Rewards & Sticker Milestones
  cursor.drawSectionTitle('4. Rewards & Sticker Milestones');
  const stickerNames = report.rewards.badges.map((code) => {
    const match = STICKER_CATALOG.find((s) => s.code === code);
    return match ? match.name : code;
  });
  cursor.drawWrapped(
    `Stars earned in window: ${report.rewards.totalStars} | Points earned: ${report.rewards.totalPoints} | Sticker milestones: ${stickerNames.length > 0 ? stickerNames.join(', ') : 'None unlocked in this period'}`,
    { size: 9.2 },
  );
  cursor.y -= 6;

  // 5. Activity Log & Educator Observations
  cursor.drawSectionTitle('5. Activity Log & Educator Observations');
  if (report.recentAttempts.length === 0) {
    cursor.drawWrapped('No attempts or observations recorded in this reporting period.', {
      color: COLOR_MUTED,
    });
  } else {
    for (const att of report.recentAttempts) {
      cursor.ensureSpace(34);
      const statusText = att.status === 'COMPLETED' ? 'Completed' : 'Stopped early';
      const headerLine = `${formatDateTimeReadable(att.completedAt, tz)} - ${att.activityTitle} (${att.difficulty}) | ${att.correctCount}/${att.totalQuestions} (${Math.round(att.accuracy)}%) | ${statusText} | ${att.retries} retries`;
      cursor.drawWrapped(headerLine, { size: 8.8, bold: true });

      if (att.educatorNotes.length === 0) {
        cursor.drawWrapped('No educator observation recorded for this attempt.', {
          x: MARGIN_X + 12,
          maxWidth: CONTENT_WIDTH - 12,
          size: 8.2,
          color: COLOR_MUTED,
        });
      } else {
        for (const note of att.educatorNotes) {
          const assist = ASSISTANCE_LABEL[note.assistanceLevel] ?? note.assistanceLevel;
          const author = note.educatorName ?? 'Educator';
          const textPart = note.text ? `: ${note.text}` : '';
          cursor.drawWrapped(`[${assist}] (${author})${textPart}`, {
            x: MARGIN_X + 12,
            maxWidth: CONTENT_WIDTH - 12,
            size: 8.4,
            color: COLOR_INK,
          });
        }
      }
      cursor.y -= 6;
    }
  }

  cursor.drawFooters(
    `MindSpark PPDK USM - Confidential Learner Progress Report (${report.student.displayName})`,
  );
  return doc.save();
}

export async function generateEducatorWeeklySummaryPdf(
  overview: ProgressOverviewResponse,
  reports: StudentProgressReport[],
  meta: { educatorName: string },
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(
    `MindSpark Weekly Educator Summary - ${toPdfSafeText(overview.week ?? overview.range)}`,
  );
  doc.setAuthor(toPdfSafeText(meta.educatorName));
  doc.setCreator('MindSpark PPDK Digital Learning Platform');

  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const cursor = new PdfCursor(doc, fontRegular, fontBold);

  const tz = overview.timeZone ?? 'Asia/Kuala_Lumpur';
  const periodText = overview.periodLabel ?? overview.week ?? overview.range;
  const totalCompleted = overview.learners.reduce((sum, l) => sum + l.completedCount, 0);
  const totalAttempts = overview.learners.reduce((sum, l) => sum + l.attemptsCount, 0);
  const activeWithAttempts = overview.learners.filter((l) => l.attemptsCount > 0).length;
  const accValues = overview.learners
    .map((l) => l.averageAccuracy)
    .filter((v): v is number => v !== null);
  const cohortAvgAccuracy =
    accValues.length > 0
      ? Math.round(accValues.reduce((sum, v) => sum + v, 0) / accValues.length)
      : null;
  const totalStars = reports.reduce((sum, r) => sum + r.rewards.totalStars, 0);
  const totalNotes = reports.reduce((sum, r) => sum + r.summary.notesCount, 0);

  drawBannerHeader(cursor, 'Consolidated Weekly Educator Summary', `${periodText} (${tz})`, [
    `Educator: ${meta.educatorName}   |   Assigned Active Learners: ${overview.learners.length}`,
    `Generated: ${formatDateTimeReadable(overview.generatedAt, tz)}`,
  ]);

  cursor.drawSectionTitle('1. Cohort Weekly Overview');
  drawMetricBoxes(cursor, [
    {
      label: 'ACTIVE LEARNERS',
      value: `${activeWithAttempts}/${overview.learners.length}`,
      sub: 'Had activity this week',
    },
    {
      label: 'COMPLETED',
      value: `${totalCompleted}/${totalAttempts}`,
      sub: 'Total attempts completed',
    },
    {
      label: 'COHORT ACCURACY',
      value: cohortAvgAccuracy !== null ? `${cohortAvgAccuracy}%` : '-',
      sub: 'Across active learners',
    },
    {
      label: 'REWARDS & NOTES',
      value: `${totalStars} stars`,
      sub: `${totalNotes} educator observations`,
    },
  ]);

  cursor.drawSectionTitle('2. Assigned Learner Breakdown');
  if (overview.learners.length === 0) {
    cursor.drawWrapped('No active learners are currently assigned to your account.', {
      color: COLOR_MUTED,
    });
  } else {
    const cols = [
      MARGIN_X,
      MARGIN_X + 165,
      MARGIN_X + 245,
      MARGIN_X + 320,
      MARGIN_X + 390,
      MARGIN_X + 455,
    ];
    const headers = ['Learner', 'Completed', 'Accuracy', 'Stars', 'Notes', 'Unobserved'];
    headers.forEach((h, i) => {
      cursor.page.drawText(h, {
        x: cols[i],
        y: cursor.y,
        size: 8,
        font: fontBold,
        color: COLOR_MUTED,
      });
    });
    cursor.y -= 12;

    const reportByStudent = new Map(reports.map((r) => [r.student.id, r]));

    for (const learner of overview.learners) {
      cursor.ensureSpace(22);
      const rep = reportByStudent.get(learner.studentId);
      const stars = rep?.rewards.totalStars ?? 0;
      const notes = rep?.summary.notesCount ?? 0;

      cursor.page.drawText(toPdfSafeText(learner.displayName).slice(0, 28), {
        x: cols[0],
        y: cursor.y,
        size: 8.8,
        font: fontBold,
        color: COLOR_INK,
      });
      cursor.page.drawText(`${learner.completedCount}/${learner.attemptsCount}`, {
        x: cols[1],
        y: cursor.y,
        size: 8.5,
        font: fontRegular,
        color: COLOR_INK,
      });
      cursor.page.drawText(
        learner.averageAccuracy !== null ? `${Math.round(learner.averageAccuracy)}%` : '-',
        { x: cols[2], y: cursor.y, size: 8.5, font: fontRegular, color: COLOR_INK },
      );
      cursor.page.drawText(String(stars), {
        x: cols[3],
        y: cursor.y,
        size: 8.5,
        font: fontRegular,
        color: COLOR_INK,
      });
      cursor.page.drawText(String(notes), {
        x: cols[4],
        y: cursor.y,
        size: 8.5,
        font: fontRegular,
        color: COLOR_INK,
      });
      cursor.page.drawText(String(learner.attemptsWithoutNotes), {
        x: cols[5],
        y: cursor.y,
        size: 8.5,
        font: fontRegular,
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

  cursor.drawFooters(`MindSpark PPDK USM - Weekly Educator Summary (${meta.educatorName})`);
  return doc.save();
}
