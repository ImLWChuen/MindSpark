import { getStroke } from 'perfect-freehand';
import type { SensoryVisualTheme } from '@shared/models/index.js';
import {
  BRUSH_SIZE_CONFIG,
  CALM_INK_SWATCHES,
  DEFAULT_PEN_PRESETS,
  getWhiteboardThemeConfig,
  STICKY_NOTE_COLORS,
  type BrushSizePreset,
  type ElementBounds,
  type PenPreset,
  type SelectionRef,
  type StrokePoint,
  type WhiteboardBoardObject,
  type WhiteboardDraft,
  type WhiteboardHistoryState,
  type WhiteboardSceneSnapshot,
  type WhiteboardShapeObject,
  type WhiteboardStroke,
  type WhiteboardTemplate,
  type WhiteboardTool,
} from './whiteboardTypes.js';

export const WHITEBOARD_DRAFT_STORAGE_PREFIX = 'ms_whiteboard_draft_v1:';
export const WHITEBOARD_DRAFT_STORAGE_KEY = 'ms_whiteboard_draft_v1';
export const WHITEBOARD_RECENT_COLORS_KEY = 'ms_whiteboard_recent_colors_v1';
export const WHITEBOARD_PRESETS_KEY = 'ms_whiteboard_pen_presets_v1';
export const WHITEBOARD_THEME_STORAGE_KEY = 'ms_whiteboard_board_theme_v1';
export const MAX_PERSISTED_STROKES = 300;
export const MAX_HISTORY_SNAPSHOTS = 40;
export const MIN_OBJECT_SIZE = 18;

const ALL_VALID_TEMPLATES: readonly WhiteboardTemplate[] = [
  'blank',
  'lined',
  'dot-grid',
  'ten-frame',
  'five-frame',
  'graph-paper',
  'handwriting',
  'number-line',
  'music-staff',
] as const;

export function buildWhiteboardDraftKey(ownerAccountId: string, scopeKey: string): string {
  return `${WHITEBOARD_DRAFT_STORAGE_PREFIX}${ownerAccountId}:${scopeKey}`;
}

export function generateWhiteboardId(prefix = 'wb'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
}

/**
 * Normalizes pointer pressure across Apple Pencil / stylus, mouse, and touch.
 * Genuine stylus pressure is clamped to [0.08, 1]; mouse/touch uses neutral 0.5
 * so perfect-freehand's velocity simulation can create natural tapers.
 */
export function normalizePointerPressure(
  pressure: number | undefined,
  pointerType: string,
): number {
  if (pointerType === 'pen') {
    if (typeof pressure !== 'number' || Number.isNaN(pressure) || pressure <= 0) {
      return 0.5;
    }
    return Math.min(1, Math.max(0.08, pressure));
  }
  return 0.5;
}

/**
 * Computes subtle tilt-driven nib broadening (0–35%) when Apple Pencil or a
 * tilt-capable stylus reports tiltX/tiltY. Returns 1 for flat/non-tilt input.
 */
export function computeTiltMultiplier(tiltX?: number, tiltY?: number): number {
  if (typeof tiltX !== 'number' || typeof tiltY !== 'number') return 1;
  const tiltMag = Math.min(60, Math.hypot(tiltX, tiltY));
  return 1 + (tiltMag / 60) * 0.35;
}

/**
 * Palm rejection filter for drawing surfaces:
 * - Always accepts 'pen' (Apple Pencil / stylus) and 'mouse'
 * - Rejects 'touch' drawing strokes when Stylus-Only mode is active (touch panning/object manipulation stays active)
 */
export function shouldAcceptStrokePointer(pointerType: string, penOnly: boolean): boolean {
  if (pointerType === 'pen') return true;
  if (pointerType === 'touch') return !penOnly;
  return true;
}

export function getBrushPixelSize(tool: WhiteboardTool, preset: BrushSizePreset): number {
  const cfg = BRUSH_SIZE_CONFIG[preset];
  if (tool === 'highlighter') return cfg.highlighter;
  if (tool === 'eraser') return cfg.eraser;
  if (tool === 'shape') return cfg.shape;
  return cfg.pen;
}

/** Resolves ink color against Dark Slate so pure black swaps automatically to high-contrast light ink when desired */
export function resolveStrokeDrawColor(color: string, theme: SensoryVisualTheme): string {
  const lower = color.trim().toLowerCase();
  if (theme === 'dark_slate' && (lower === '#0f172a' || lower === '#000000')) {
    return '#F8FAFC';
  }
  if (theme !== 'dark_slate' && lower === '#ffffff') {
    return '#FFFFFF';
  }
  return color;
}

export function buildStrokeOutline(stroke: WhiteboardStroke): number[][] {
  if (stroke.points.length === 0) return [];
  if (stroke.tool === 'highlighter') {
    return getStroke(stroke.points, {
      size: stroke.size,
      thinning: 0.08,
      smoothing: 0.65,
      streamline: 0.55,
      simulatePressure: false,
      start: { cap: true, taper: 0 },
      end: { cap: true, taper: 0 },
    });
  }
  if (stroke.tool === 'eraser') {
    return getStroke(stroke.points, {
      size: stroke.size,
      thinning: 0,
      smoothing: 0.5,
      streamline: 0.5,
      simulatePressure: false,
    });
  }
  return getStroke(stroke.points, {
    size: stroke.size,
    thinning: stroke.isPenInput ? 0.58 : 0.42,
    smoothing: 0.55,
    streamline: 0.5,
    simulatePressure: !stroke.isPenInput,
    start: { cap: true, taper: 0 },
    end: { cap: true, taper: 0 },
  });
}

export function getSvgPathFromStroke(outline: number[][]): string {
  if (outline.length === 0) return '';
  if (outline.length === 1) {
    const [x, y] = outline[0];
    return `M ${x.toFixed(2)} ${y.toFixed(2)} Z`;
  }
  const d: string[] = [];
  const [firstX, firstY] = outline[0];
  d.push(`M ${firstX.toFixed(2)} ${firstY.toFixed(2)} Q`);
  for (let i = 0; i < outline.length; i += 1) {
    const [x0, y0] = outline[i];
    const [x1, y1] = outline[(i + 1) % outline.length];
    const mx = (x0 + x1) / 2;
    const my = (y0 + y1) / 2;
    d.push(`${x0.toFixed(2)} ${y0.toFixed(2)} ${mx.toFixed(2)} ${my.toFixed(2)}`);
  }
  d.push('Z');
  return d.join(' ');
}

export function renderTemplateBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  template: WhiteboardTemplate,
  theme: SensoryVisualTheme = 'soft_cream',
): void {
  const palette = getWhiteboardThemeConfig(theme);
  ctx.save();
  ctx.fillStyle = palette.canvasBg;
  ctx.fillRect(0, 0, width, height);

  if (template === 'lined') {
    const rowHeight = 64;
    const startY = 56;
    for (let y = startY; y < height - 24; y += rowHeight) {
      ctx.beginPath();
      ctx.strokeStyle = palette.lineColor;
      ctx.lineWidth = 1;
      ctx.setLineDash([]);
      ctx.moveTo(24, y - rowHeight * 0.5);
      ctx.lineTo(width - 24, y - rowHeight * 0.5);
      ctx.stroke();

      ctx.beginPath();
      ctx.strokeStyle = palette.midlineColor;
      ctx.lineWidth = 1;
      ctx.setLineDash([6, 6]);
      ctx.moveTo(24, y - rowHeight * 0.25);
      ctx.lineTo(width - 24, y - rowHeight * 0.25);
      ctx.stroke();

      ctx.beginPath();
      ctx.strokeStyle = palette.lineColor;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([]);
      ctx.moveTo(24, y);
      ctx.lineTo(width - 24, y);
      ctx.stroke();
    }
  } else if (template === 'handwriting') {
    const groupHeight = 96;
    const topMargin = 48;
    for (let y = topMargin; y + 60 < height - 20; y += groupHeight) {
      // Top sky line
      ctx.beginPath();
      ctx.strokeStyle = palette.midlineColor;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([]);
      ctx.moveTo(28, y);
      ctx.lineTo(width - 28, y);
      ctx.stroke();

      // Dashed midline
      ctx.beginPath();
      ctx.strokeStyle = palette.accentLine;
      ctx.lineWidth = 1.25;
      ctx.setLineDash([8, 6]);
      ctx.moveTo(28, y + 28);
      ctx.lineTo(width - 28, y + 28);
      ctx.stroke();

      // Baseline
      ctx.beginPath();
      ctx.strokeStyle = palette.lineColor;
      ctx.lineWidth = 1.8;
      ctx.setLineDash([]);
      ctx.moveTo(28, y + 56);
      ctx.lineTo(width - 28, y + 56);
      ctx.stroke();

      // Descender faint line
      ctx.beginPath();
      ctx.strokeStyle = palette.lineColor;
      ctx.lineWidth = 0.8;
      ctx.setLineDash([3, 5]);
      ctx.moveTo(28, y + 74);
      ctx.lineTo(width - 28, y + 74);
      ctx.stroke();
    }
  } else if (template === 'dot-grid') {
    const spacing = 28;
    ctx.fillStyle = palette.lineColor;
    for (let y = spacing; y < height; y += spacing) {
      for (let x = spacing; x < width; x += spacing) {
        ctx.beginPath();
        ctx.arc(x, y, 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (template === 'graph-paper') {
    const step = 32;
    ctx.setLineDash([]);
    for (let x = step; x < width; x += step) {
      const major = x % (step * 4) === 0;
      ctx.beginPath();
      ctx.strokeStyle = major ? palette.midlineColor : palette.lineColor;
      ctx.lineWidth = major ? 1.4 : 0.75;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = step; y < height; y += step) {
      const major = y % (step * 4) === 0;
      ctx.beginPath();
      ctx.strokeStyle = major ? palette.midlineColor : palette.lineColor;
      ctx.lineWidth = major ? 1.4 : 0.75;
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  } else if (template === 'ten-frame' || template === 'five-frame') {
    const cols = 5;
    const rows = template === 'ten-frame' ? 2 : 1;
    const paddingX = Math.max(32, width * 0.08);
    const frameGap = Math.max(24, height * 0.06);
    const maxCellW = (width - paddingX * 2) / cols;
    const maxCellH = (height - 96 - frameGap) / (rows * 2);
    const cellSize = Math.max(44, Math.min(110, Math.floor(Math.min(maxCellW, maxCellH))));
    const frameW = cellSize * cols;
    const frameH = cellSize * rows;
    const totalH = frameH * 2 + frameGap;
    const originX = Math.round((width - frameW) / 2);
    const originY = Math.max(28, Math.round((height - totalH) / 2));

    const drawFrame = (topY: number) => {
      ctx.strokeStyle = palette.midlineColor;
      ctx.fillStyle =
        theme === 'dark_slate' ? 'rgba(30, 58, 95, 0.25)' : 'rgba(232, 240, 255, 0.38)';
      ctx.lineWidth = 2;
      ctx.fillRect(originX, topY, frameW, frameH);
      ctx.strokeRect(originX, topY, frameW, frameH);

      ctx.strokeStyle = palette.lineColor;
      ctx.lineWidth = 1.5;
      for (let c = 1; c < cols; c += 1) {
        const x = originX + c * cellSize;
        ctx.beginPath();
        ctx.moveTo(x, topY);
        ctx.lineTo(x, topY + frameH);
        ctx.stroke();
      }
      if (rows > 1) {
        ctx.beginPath();
        ctx.moveTo(originX, topY + cellSize);
        ctx.lineTo(originX + frameW, topY + cellSize);
        ctx.stroke();
      }
    };

    drawFrame(originY);
    if (originY + frameH + frameGap + frameH <= height - 16) {
      drawFrame(originY + frameH + frameGap);
    }
  } else if (template === 'number-line') {
    const midY = Math.round(height * 0.5);
    const padX = Math.max(44, Math.round(width * 0.06));
    const lineW = Math.max(120, width - padX * 2);
    const maxVal = 20;
    const stepX = lineW / maxVal;

    ctx.setLineDash([]);
    ctx.strokeStyle = palette.midlineColor;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(padX - 14, midY);
    ctx.lineTo(padX + lineW + 14, midY);
    ctx.stroke();

    // End arrows
    ctx.beginPath();
    ctx.moveTo(padX - 4, midY - 7);
    ctx.lineTo(padX - 16, midY);
    ctx.lineTo(padX - 4, midY + 7);
    ctx.moveTo(padX + lineW + 4, midY - 7);
    ctx.lineTo(padX + lineW + 16, midY);
    ctx.lineTo(padX + lineW + 4, midY + 7);
    ctx.stroke();

    if (typeof ctx.fillText === 'function') {
      ctx.font = '700 13px Montserrat, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
    }
    ctx.fillStyle = palette.inkDefault;
    for (let i = 0; i <= maxVal; i += 1) {
      const tx = padX + i * stepX;
      const isMajor = i % 5 === 0;
      ctx.beginPath();
      ctx.strokeStyle = isMajor ? palette.accentLine : palette.lineColor;
      ctx.lineWidth = isMajor ? 2 : 1.3;
      ctx.moveTo(tx, midY - (isMajor ? 14 : 9));
      ctx.lineTo(tx, midY + (isMajor ? 14 : 9));
      ctx.stroke();
      if (typeof ctx.fillText === 'function') {
        ctx.fillText(String(i), tx, midY + 18);
      }
    }
  } else if (template === 'music-staff') {
    const staveGap = 108;
    const lineGap = 14;
    ctx.setLineDash([]);
    ctx.strokeStyle = palette.lineColor;
    ctx.lineWidth = 1.35;
    for (let baseY = 64; baseY + lineGap * 4 < height - 28; baseY += staveGap) {
      for (let line = 0; line < 5; line += 1) {
        const y = baseY + line * lineGap;
        ctx.beginPath();
        ctx.moveTo(32, y);
        ctx.lineTo(width - 32, y);
        ctx.stroke();
      }
      // Measure bar dividers
      ctx.beginPath();
      ctx.moveTo(32, baseY);
      ctx.lineTo(32, baseY + lineGap * 4);
      ctx.moveTo(width / 2, baseY);
      ctx.lineTo(width / 2, baseY + lineGap * 4);
      ctx.moveTo(width - 32, baseY);
      ctx.lineTo(width - 32, baseY + lineGap * 4);
      ctx.stroke();
    }
  }

  ctx.restore();
}

export function renderStrokeOnInkContext(
  ctx: CanvasRenderingContext2D,
  stroke: WhiteboardStroke,
  theme: SensoryVisualTheme = 'soft_cream',
): void {
  const outline = buildStrokeOutline(stroke);
  if (outline.length === 0) return;
  const pathData = getSvgPathFromStroke(outline);
  if (!pathData) return;

  const bounds = getStrokeBounds(stroke);
  const cx = bounds.x + bounds.width / 2;
  const cy = bounds.y + bounds.height / 2;

  ctx.save();
  if (stroke.rotation) {
    ctx.translate(cx, cy);
    ctx.rotate(stroke.rotation);
    ctx.translate(-cx, -cy);
  }

  const effectiveOpacity =
    typeof stroke.opacity === 'number'
      ? Math.max(0.08, Math.min(1, stroke.opacity))
      : stroke.tool === 'highlighter'
        ? 0.32
        : 1;

  if (stroke.tool === 'eraser') {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(0, 0, 0, 1)';
  } else {
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = effectiveOpacity;
    ctx.fillStyle = resolveStrokeDrawColor(stroke.color, theme);
  }

  if (typeof Path2D !== 'undefined') {
    ctx.fill(new Path2D(pathData));
  } else {
    ctx.beginPath();
    ctx.moveTo(outline[0][0], outline[0][1]);
    for (let i = 1; i < outline.length; i += 1) {
      ctx.lineTo(outline[i][0], outline[i][1]);
    }
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawPolygon(
  ctx: CanvasRenderingContext2D,
  points: Array<[number, number]>,
  closed = true,
) {
  if (points.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i += 1) {
    ctx.lineTo(points[i][0], points[i][1]);
  }
  if (closed) ctx.closePath();
}

function renderShapeObject(
  ctx: CanvasRenderingContext2D,
  obj: WhiteboardShapeObject,
  theme: SensoryVisualTheme,
) {
  const strokeColor = resolveStrokeDrawColor(obj.strokeColor, theme);
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = Math.max(1.5, obj.strokeWidth);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.globalAlpha = Math.max(0.1, Math.min(1, obj.opacity));

  const x = obj.x;
  const y = obj.y;
  const w = obj.width;
  const h = obj.height;

  if (obj.shapeKind === 'circle' || obj.shapeKind === 'oval') {
    ctx.beginPath();
    ctx.ellipse(x + w / 2, y + h / 2, Math.max(1, w / 2), Math.max(1, h / 2), 0, 0, Math.PI * 2);
    if (obj.fillColor) {
      ctx.fillStyle = obj.fillColor;
      ctx.fill();
    }
    ctx.stroke();
    return;
  }

  if (obj.shapeKind === 'square' || obj.shapeKind === 'rectangle') {
    if (obj.fillColor) {
      ctx.fillStyle = obj.fillColor;
      ctx.fillRect(x, y, w, h);
    }
    ctx.strokeRect(x, y, w, h);
    return;
  }

  if (obj.shapeKind === 'triangle') {
    drawPolygon(ctx, [
      [x + w / 2, y],
      [x + w, y + h],
      [x, y + h],
    ]);
    if (obj.fillColor) {
      ctx.fillStyle = obj.fillColor;
      ctx.fill();
    }
    ctx.stroke();
    return;
  }

  if (obj.shapeKind === 'parallelogram') {
    const skew = Math.min(w * 0.28, 36);
    drawPolygon(ctx, [
      [x + skew, y],
      [x + w, y],
      [x + w - skew, y + h],
      [x, y + h],
    ]);
    if (obj.fillColor) {
      ctx.fillStyle = obj.fillColor;
      ctx.fill();
    }
    ctx.stroke();
    return;
  }

  if (obj.shapeKind === 'pentagon' || obj.shapeKind === 'hexagon') {
    const sides = obj.shapeKind === 'pentagon' ? 5 : 6;
    const cx = x + w / 2;
    const cy = y + h / 2;
    const rx = w / 2;
    const ry = h / 2;
    const pts: Array<[number, number]> = [];
    for (let i = 0; i < sides; i += 1) {
      const theta = -Math.PI / 2 + (i * 2 * Math.PI) / sides;
      pts.push([cx + rx * Math.cos(theta), cy + ry * Math.sin(theta)]);
    }
    drawPolygon(ctx, pts);
    if (obj.fillColor) {
      ctx.fillStyle = obj.fillColor;
      ctx.fill();
    }
    ctx.stroke();
    return;
  }

  if (obj.shapeKind === 'line') {
    const midY = y + h / 2;
    ctx.beginPath();
    ctx.moveTo(x, midY);
    ctx.lineTo(x + w, midY);
    ctx.stroke();
    return;
  }

  // Arrow
  const midY = y + h / 2;
  const headLen = Math.min(28, Math.max(12, w * 0.22));
  const headHalf = Math.min(18, Math.max(8, h * 0.38));
  ctx.beginPath();
  ctx.moveTo(x, midY);
  ctx.lineTo(x + w, midY);
  ctx.moveTo(x + w - headLen, midY - headHalf);
  ctx.lineTo(x + w, midY);
  ctx.lineTo(x + w - headLen, midY + headHalf);
  ctx.stroke();
}

function wrapTextLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const paragraphs = text.split('\n');
  const lines: string[] = [];
  for (const para of paragraphs) {
    if (!para) {
      lines.push('');
      continue;
    }
    const words = para.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      const measured =
        typeof ctx.measureText === 'function'
          ? ctx.measureText(candidate).width
          : candidate.length * 9;
      if (measured > maxWidth && current) {
        lines.push(current);
        current = word;
      } else {
        current = candidate;
      }
    }
    if (current) lines.push(current);
  }
  return lines.length > 0 ? lines : [''];
}

export function renderBoardObject(
  ctx: CanvasRenderingContext2D,
  obj: WhiteboardBoardObject,
  theme: SensoryVisualTheme = 'soft_cream',
  imageCache?: Map<string, HTMLImageElement>,
): void {
  const cx = obj.x + obj.width / 2;
  const cy = obj.y + obj.height / 2;

  ctx.save();
  if (obj.rotation) {
    ctx.translate(cx, cy);
    ctx.rotate(obj.rotation);
    ctx.translate(-cx, -cy);
  }

  if (obj.kind === 'shape') {
    renderShapeObject(ctx, obj, theme);
    ctx.restore();
    return;
  }

  if (obj.kind === 'sticky') {
    const palette = STICKY_NOTE_COLORS[obj.noteColor] ?? STICKY_NOTE_COLORS.butter;
    const r = 14;
    ctx.fillStyle = palette.bg;
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(obj.x, obj.y, obj.width, obj.height, r);
    } else {
      ctx.rect(obj.x, obj.y, obj.width, obj.height);
    }
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = palette.ink;
    ctx.font = '600 16px Montserrat, system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const lines = wrapTextLines(ctx, obj.text || 'Note', Math.max(40, obj.width - 28));
    lines.forEach((line, idx) => {
      const ly = obj.y + 14 + idx * 22;
      if (ly < obj.y + obj.height - 14 && typeof ctx.fillText === 'function') {
        ctx.fillText(line, obj.x + 14, ly);
      }
    });
    ctx.restore();
    return;
  }

  if (obj.kind === 'text') {
    ctx.fillStyle = resolveStrokeDrawColor(obj.color, theme);
    ctx.font = `700 ${Math.max(14, obj.fontSize)}px Montserrat, system-ui, sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const lines = wrapTextLines(ctx, obj.text || 'Text', Math.max(60, obj.width - 12));
    const lineH = Math.round(obj.fontSize * 1.32);
    lines.forEach((line, idx) => {
      if (typeof ctx.fillText === 'function') {
        ctx.fillText(line, obj.x + 6, obj.y + 6 + idx * lineH);
      }
    });
    ctx.restore();
    return;
  }

  if (obj.kind === 'image') {
    const cached = imageCache?.get(obj.dataUrl);
    if (cached && cached.complete && cached.naturalWidth > 0) {
      ctx.drawImage(cached, obj.x, obj.y, obj.width, obj.height);
    } else {
      ctx.fillStyle = 'rgba(226, 232, 240, 0.7)';
      ctx.fillRect(obj.x, obj.y, obj.width, obj.height);
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(obj.x, obj.y, obj.width, obj.height);
    }
    ctx.restore();
  }
}

export function createHistoryState(
  initialStrokes: WhiteboardStroke[] = [],
  initialObjects: WhiteboardBoardObject[] = [],
): WhiteboardHistoryState {
  return {
    strokes: [...initialStrokes],
    objects: [...initialObjects],
    redoStack: [],
    clearedSnapshot: null,
    clearedObjectsSnapshot: null,
  };
}

function makeSnapshot(state: WhiteboardHistoryState): WhiteboardSceneSnapshot {
  return {
    strokes: [...state.strokes],
    objects: [...state.objects],
  };
}

export function getNextZIndex(state: Pick<WhiteboardHistoryState, 'strokes' | 'objects'>): number {
  let maxZ = 0;
  for (const s of state.strokes) {
    if ((s.zIndex ?? 0) > maxZ) maxZ = s.zIndex ?? 0;
  }
  for (const o of state.objects) {
    if (o.zIndex > maxZ) maxZ = o.zIndex;
  }
  return maxZ + 1;
}

export function pushStroke(
  state: WhiteboardHistoryState,
  stroke: WhiteboardStroke,
): WhiteboardHistoryState {
  const withZ: WhiteboardStroke =
    stroke.zIndex !== undefined ? stroke : { ...stroke, zIndex: getNextZIndex(state) };
  return {
    strokes: [...state.strokes, withZ],
    objects: state.objects,
    redoStack: [],
    clearedSnapshot: null,
  };
}

export function pushBoardObject(
  state: WhiteboardHistoryState,
  obj: WhiteboardBoardObject,
): WhiteboardHistoryState {
  return {
    strokes: state.strokes,
    objects: [...state.objects, { ...obj, zIndex: obj.zIndex || getNextZIndex(state) }],
    redoStack: [],
    clearedSnapshot: null,
  };
}

export function updateBoardSceneWithHistory(
  state: WhiteboardHistoryState,
  nextStrokes: WhiteboardStroke[],
  nextObjects: WhiteboardBoardObject[],
): WhiteboardHistoryState {
  return {
    strokes: nextStrokes,
    objects: nextObjects,
    redoStack: [],
    clearedSnapshot: null,
  };
}

export function undoStroke(state: WhiteboardHistoryState): WhiteboardHistoryState {
  const totalCount = state.strokes.length + state.objects.length;
  if (totalCount === 0) return state;

  // Undo the most recently created item (highest zIndex across strokes & objects)
  const lastStroke = state.strokes[state.strokes.length - 1];
  const lastObj = state.objects[state.objects.length - 1];
  const strokeZ = lastStroke ? (lastStroke.zIndex ?? state.strokes.length) : -1;
  const objZ = lastObj ? lastObj.zIndex : -1;

  if (objZ > strokeZ && lastObj) {
    return {
      strokes: state.strokes,
      objects: state.objects.slice(0, -1),
      redoStack: [makeSnapshot(state), ...state.redoStack].slice(0, MAX_HISTORY_SNAPSHOTS),
      clearedSnapshot: null,
    };
  }

  return {
    strokes: state.strokes.slice(0, -1),
    objects: state.objects,
    redoStack: [makeSnapshot(state), ...state.redoStack].slice(0, MAX_HISTORY_SNAPSHOTS),
    clearedSnapshot: null,
  };
}

export function redoStroke(state: WhiteboardHistoryState): WhiteboardHistoryState {
  if (state.redoStack.length === 0) return state;
  const [restored, ...remainingRedo] = state.redoStack;
  return {
    strokes: restored.strokes,
    objects: restored.objects,
    redoStack: remainingRedo,
    clearedSnapshot: null,
  };
}

export function clearBoard(state: WhiteboardHistoryState): WhiteboardHistoryState {
  if (state.strokes.length === 0 && state.objects.length === 0) return state;
  return {
    strokes: [],
    objects: [],
    redoStack: [],
    clearedSnapshot: state.strokes,
    clearedObjectsSnapshot: state.objects,
  };
}

export function restoreClearedBoard(state: WhiteboardHistoryState): WhiteboardHistoryState {
  if (!state.clearedSnapshot && !state.clearedObjectsSnapshot) return state;
  return {
    strokes: state.clearedSnapshot ?? [],
    objects: state.clearedObjectsSnapshot ?? [],
    redoStack: [],
    clearedSnapshot: null,
    clearedObjectsSnapshot: null,
  };
}

/* ==========================================================================
   Object Selection, Hit Testing, Lasso, Transform & Layering Geometry
   ========================================================================== */

export function getStrokeBounds(stroke: WhiteboardStroke): ElementBounds {
  if (stroke.points.length === 0) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [px, py] of stroke.points) {
    if (px < minX) minX = px;
    if (py < minY) minY = py;
    if (px > maxX) maxX = px;
    if (py > maxY) maxY = py;
  }
  const pad = Math.max(8, stroke.size * 0.6);
  return {
    x: minX - pad,
    y: minY - pad,
    width: Math.max(MIN_OBJECT_SIZE, maxX - minX + pad * 2),
    height: Math.max(MIN_OBJECT_SIZE, maxY - minY + pad * 2),
  };
}

export function getObjectBounds(obj: WhiteboardBoardObject): ElementBounds {
  return {
    x: obj.x,
    y: obj.y,
    width: obj.width,
    height: obj.height,
  };
}

export function getSelectionBoundingBox(
  selection: SelectionRef[],
  strokes: WhiteboardStroke[],
  objects: WhiteboardBoardObject[],
): ElementBounds | null {
  if (selection.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let found = false;

  for (const ref of selection) {
    const b =
      ref.category === 'stroke'
        ? (() => {
            const s = strokes.find((item) => item.id === ref.id);
            return s ? getStrokeBounds(s) : null;
          })()
        : (() => {
            const o = objects.find((item) => item.id === ref.id);
            return o ? getObjectBounds(o) : null;
          })();
    if (!b) continue;
    found = true;
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.width);
    maxY = Math.max(maxY, b.y + b.height);
  }

  return found ? { x: minX, y: minY, width: maxX - minX, height: maxY - minY } : null;
}

function unrotatePoint(
  px: number,
  py: number,
  cx: number,
  cy: number,
  rotation = 0,
): [number, number] {
  if (!rotation) return [px, py];
  const cos = Math.cos(-rotation);
  const sin = Math.sin(-rotation);
  const dx = px - cx;
  const dy = py - cy;
  return [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos];
}

export function isPointInStroke(stroke: WhiteboardStroke, px: number, py: number): boolean {
  if (stroke.tool === 'eraser' || stroke.points.length === 0) return false;
  const b = getStrokeBounds(stroke);
  const [lx, ly] = unrotatePoint(px, py, b.x + b.width / 2, b.y + b.height / 2, stroke.rotation);
  const threshold = Math.max(12, stroke.size * 0.85);
  for (const [sx, sy] of stroke.points) {
    if (Math.hypot(lx - sx, ly - sy) <= threshold) return true;
  }
  return false;
}

export function isPointInObject(obj: WhiteboardBoardObject, px: number, py: number): boolean {
  const cx = obj.x + obj.width / 2;
  const cy = obj.y + obj.height / 2;
  const [lx, ly] = unrotatePoint(px, py, cx, cy, obj.rotation);
  const pad = 6;
  return (
    lx >= obj.x - pad &&
    lx <= obj.x + obj.width + pad &&
    ly >= obj.y - pad &&
    ly <= obj.y + obj.height + pad
  );
}

export function findTopElementAtPoint(
  px: number,
  py: number,
  strokes: WhiteboardStroke[],
  objects: WhiteboardBoardObject[],
): SelectionRef | null {
  type Candidate = { ref: SelectionRef; zIndex: number };
  const hits: Candidate[] = [];

  strokes.forEach((s, idx) => {
    if (isPointInStroke(s, px, py)) {
      hits.push({ ref: { category: 'stroke', id: s.id }, zIndex: s.zIndex ?? idx });
    }
  });
  objects.forEach((o) => {
    if (isPointInObject(o, px, py)) {
      hits.push({ ref: { category: 'object', id: o.id }, zIndex: o.zIndex });
    }
  });

  if (hits.length === 0) return null;
  hits.sort((a, b) => b.zIndex - a.zIndex);
  return hits[0].ref;
}

export function pointInPolygon(px: number, py: number, polygon: Array<[number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function findElementsInLasso(
  lassoPolygon: Array<[number, number]>,
  strokes: WhiteboardStroke[],
  objects: WhiteboardBoardObject[],
): SelectionRef[] {
  if (lassoPolygon.length < 3) return [];
  const selected: SelectionRef[] = [];

  for (const s of strokes) {
    if (s.tool === 'eraser') continue;
    const b = getStrokeBounds(s);
    const centerIn = pointInPolygon(b.x + b.width / 2, b.y + b.height / 2, lassoPolygon);
    const anyPtIn = s.points.some(([px, py]) => pointInPolygon(px, py, lassoPolygon));
    if (centerIn || anyPtIn) {
      selected.push({ category: 'stroke', id: s.id });
    }
  }

  for (const o of objects) {
    const cx = o.x + o.width / 2;
    const cy = o.y + o.height / 2;
    if (pointInPolygon(cx, cy, lassoPolygon)) {
      selected.push({ category: 'object', id: o.id });
    }
  }

  return selected;
}

export function findElementsInMarquee(
  rect: ElementBounds,
  strokes: WhiteboardStroke[],
  objects: WhiteboardBoardObject[],
): SelectionRef[] {
  const intersects = (a: ElementBounds, b: ElementBounds) =>
    a.x <= b.x + b.width && a.x + a.width >= b.x && a.y <= b.y + b.height && a.y + a.height >= b.y;

  const selected: SelectionRef[] = [];
  for (const s of strokes) {
    if (s.tool === 'eraser') continue;
    if (intersects(rect, getStrokeBounds(s))) {
      selected.push({ category: 'stroke', id: s.id });
    }
  }
  for (const o of objects) {
    if (intersects(rect, getObjectBounds(o))) {
      selected.push({ category: 'object', id: o.id });
    }
  }
  return selected;
}

export function translateSelection(
  strokes: WhiteboardStroke[],
  objects: WhiteboardBoardObject[],
  selection: SelectionRef[],
  dx: number,
  dy: number,
): WhiteboardSceneSnapshot {
  const strokeIds = new Set(selection.filter((s) => s.category === 'stroke').map((s) => s.id));
  const objectIds = new Set(selection.filter((s) => s.category === 'object').map((s) => s.id));

  return {
    strokes: strokes.map((s) =>
      strokeIds.has(s.id)
        ? {
            ...s,
            points: s.points.map(([px, py, pr]) => [px + dx, py + dy, pr]),
          }
        : s,
    ),
    objects: objects.map((o) =>
      objectIds.has(o.id)
        ? {
            ...o,
            x: o.x + dx,
            y: o.y + dy,
          }
        : o,
    ),
  };
}

export function scaleSelectionToBounds(
  strokes: WhiteboardStroke[],
  objects: WhiteboardBoardObject[],
  selection: SelectionRef[],
  fromBounds: ElementBounds,
  toBounds: ElementBounds,
): WhiteboardSceneSnapshot {
  const sx = toBounds.width / Math.max(1, fromBounds.width);
  const sy = toBounds.height / Math.max(1, fromBounds.height);
  const strokeIds = new Set(selection.filter((s) => s.category === 'stroke').map((s) => s.id));
  const objectIds = new Set(selection.filter((s) => s.category === 'object').map((s) => s.id));

  return {
    strokes: strokes.map((s) =>
      strokeIds.has(s.id)
        ? {
            ...s,
            points: s.points.map(([px, py, pr]) => [
              toBounds.x + (px - fromBounds.x) * sx,
              toBounds.y + (py - fromBounds.y) * sy,
              pr,
            ]),
          }
        : s,
    ),
    objects: objects.map((o) =>
      objectIds.has(o.id)
        ? {
            ...o,
            x: toBounds.x + (o.x - fromBounds.x) * sx,
            y: toBounds.y + (o.y - fromBounds.y) * sy,
            width: Math.max(MIN_OBJECT_SIZE, o.width * sx),
            height: Math.max(MIN_OBJECT_SIZE, o.height * sy),
          }
        : o,
    ),
  };
}

export function rotateSelectionByAngle(
  strokes: WhiteboardStroke[],
  objects: WhiteboardBoardObject[],
  selection: SelectionRef[],
  deltaRadians: number,
): WhiteboardSceneSnapshot {
  const strokeIds = new Set(selection.filter((s) => s.category === 'stroke').map((s) => s.id));
  const objectIds = new Set(selection.filter((s) => s.category === 'object').map((s) => s.id));

  return {
    strokes: strokes.map((s) =>
      strokeIds.has(s.id) ? { ...s, rotation: (s.rotation ?? 0) + deltaRadians } : s,
    ),
    objects: objects.map((o) =>
      objectIds.has(o.id) ? { ...o, rotation: o.rotation + deltaRadians } : o,
    ),
  };
}

export function deleteSelectionFromScene(
  strokes: WhiteboardStroke[],
  objects: WhiteboardBoardObject[],
  selection: SelectionRef[],
): WhiteboardSceneSnapshot {
  const strokeIds = new Set(selection.filter((s) => s.category === 'stroke').map((s) => s.id));
  const objectIds = new Set(selection.filter((s) => s.category === 'object').map((s) => s.id));
  return {
    strokes: strokes.filter((s) => !strokeIds.has(s.id)),
    objects: objects.filter((o) => !objectIds.has(o.id)),
  };
}

export function duplicateSelectionInScene(
  strokes: WhiteboardStroke[],
  objects: WhiteboardBoardObject[],
  selection: SelectionRef[],
  offset = 24,
): { snapshot: WhiteboardSceneSnapshot; newSelection: SelectionRef[] } {
  let nextZ = getNextZIndex({ strokes, objects });
  const addedStrokes: WhiteboardStroke[] = [];
  const addedObjects: WhiteboardBoardObject[] = [];
  const newSelection: SelectionRef[] = [];

  for (const ref of selection) {
    if (ref.category === 'stroke') {
      const orig = strokes.find((s) => s.id === ref.id);
      if (!orig) continue;
      const newId = generateWhiteboardId('stroke');
      addedStrokes.push({
        ...orig,
        id: newId,
        zIndex: nextZ++,
        points: orig.points.map(([px, py, pr]) => [px + offset, py + offset, pr]),
      });
      newSelection.push({ category: 'stroke', id: newId });
    } else {
      const orig = objects.find((o) => o.id === ref.id);
      if (!orig) continue;
      const newId = generateWhiteboardId('obj');
      addedObjects.push({
        ...orig,
        id: newId,
        zIndex: nextZ++,
        x: orig.x + offset,
        y: orig.y + offset,
      });
      newSelection.push({ category: 'object', id: newId });
    }
  }

  return {
    snapshot: {
      strokes: [...strokes, ...addedStrokes],
      objects: [...objects, ...addedObjects],
    },
    newSelection,
  };
}

export function shiftSelectionLayer(
  strokes: WhiteboardStroke[],
  objects: WhiteboardBoardObject[],
  selection: SelectionRef[],
  direction: 'forward' | 'backward',
): WhiteboardSceneSnapshot {
  const strokeIds = new Set(selection.filter((s) => s.category === 'stroke').map((s) => s.id));
  const objectIds = new Set(selection.filter((s) => s.category === 'object').map((s) => s.id));

  let maxZ = 0;
  let minZ = Infinity;
  strokes.forEach((s, idx) => {
    const z = s.zIndex ?? idx + 1;
    maxZ = Math.max(maxZ, z);
    minZ = Math.min(minZ, z);
  });
  objects.forEach((o) => {
    maxZ = Math.max(maxZ, o.zIndex);
    minZ = Math.min(minZ, o.zIndex);
  });

  const targetZ = direction === 'forward' ? maxZ + 1 : Math.max(0, minZ - 1);

  return {
    strokes: strokes.map((s) => (strokeIds.has(s.id) ? { ...s, zIndex: targetZ } : s)),
    objects: objects.map((o) => (objectIds.has(o.id) ? { ...o, zIndex: targetZ } : o)),
  };
}

/* ==========================================================================
   Persistence (Account-Isolated Drafts, Recent Colours, Presets, Theme)
   ========================================================================== */

export function saveWhiteboardDraft(
  strokes: WhiteboardStroke[],
  template: WhiteboardTemplate,
  ownerAccountId = 'default',
  scopeKey = 'educator',
  objects: WhiteboardBoardObject[] = [],
): void {
  try {
    const draft: WhiteboardDraft = {
      version: objects.length > 0 ? 2 : 1,
      ownerAccountId,
      scopeKey,
      template,
      strokes: strokes.slice(-MAX_PERSISTED_STROKES),
      objects: objects.length > 0 ? objects.slice(-150) : undefined,
      updatedAt: new Date().toISOString(),
    };
    const key = buildWhiteboardDraftKey(ownerAccountId, scopeKey);
    globalThis.sessionStorage?.setItem(key, JSON.stringify(draft));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

export function loadWhiteboardDraft(
  ownerAccountId = 'default',
  scopeKey = 'educator',
): WhiteboardDraft | null {
  try {
    const key = buildWhiteboardDraftKey(ownerAccountId, scopeKey);
    const raw = globalThis.sessionStorage?.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<WhiteboardDraft>;
    if (
      (parsed.version !== 1 && parsed.version !== 2) ||
      !Array.isArray(parsed.strokes) ||
      parsed.ownerAccountId !== ownerAccountId ||
      parsed.scopeKey !== scopeKey
    ) {
      return null;
    }
    const template: WhiteboardTemplate = ALL_VALID_TEMPLATES.includes(
      parsed.template as WhiteboardTemplate,
    )
      ? (parsed.template as WhiteboardTemplate)
      : 'blank';
    return {
      version: parsed.version,
      ownerAccountId,
      scopeKey,
      template,
      strokes: parsed.strokes.slice(-MAX_PERSISTED_STROKES),
      objects: Array.isArray(parsed.objects) ? parsed.objects.slice(-150) : [],
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function clearWhiteboardDraft(ownerAccountId?: string, scopeKey?: string): void {
  try {
    if (ownerAccountId && scopeKey) {
      globalThis.sessionStorage?.removeItem(buildWhiteboardDraftKey(ownerAccountId, scopeKey));
      return;
    }
    const storage = globalThis.sessionStorage;
    if (!storage) return;
    storage.removeItem(WHITEBOARD_DRAFT_STORAGE_KEY);
    for (let i = storage.length - 1; i >= 0; i -= 1) {
      const key = storage.key(i);
      if (key && key.startsWith(WHITEBOARD_DRAFT_STORAGE_PREFIX)) {
        if (
          !ownerAccountId ||
          key.startsWith(`${WHITEBOARD_DRAFT_STORAGE_PREFIX}${ownerAccountId}:`)
        ) {
          storage.removeItem(key);
        }
      }
    }
  } catch {
    // Ignore
  }
}

export function loadRecentInkColors(): string[] {
  try {
    const raw = globalThis.localStorage?.getItem(WHITEBOARD_RECENT_COLORS_KEY);
    if (!raw) return CALM_INK_SWATCHES.slice(0, 4).map((s) => s.hex);
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((c): c is string => typeof c === 'string').slice(0, 6)
      : [];
  } catch {
    return [];
  }
}

export function recordRecentInkColor(hex: string): string[] {
  const existing = loadRecentInkColors().filter((c) => c.toLowerCase() !== hex.toLowerCase());
  const next = [hex, ...existing].slice(0, 6);
  try {
    globalThis.localStorage?.setItem(WHITEBOARD_RECENT_COLORS_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next;
}

export function loadSavedPenPresets(): PenPreset[] {
  try {
    const raw = globalThis.localStorage?.getItem(WHITEBOARD_PRESETS_KEY);
    if (!raw) return [...DEFAULT_PEN_PRESETS];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed as PenPreset[];
    }
  } catch {
    // Ignore
  }
  return [...DEFAULT_PEN_PRESETS];
}

export function savePenPresetsList(presets: PenPreset[]): void {
  try {
    globalThis.localStorage?.setItem(WHITEBOARD_PRESETS_KEY, JSON.stringify(presets.slice(0, 8)));
  } catch {
    // Ignore
  }
}

export function formatWhiteboardFilename(date: Date = new Date()): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `mindspark-whiteboard-${yyyy}-${mm}-${dd}-${hh}${min}.png`;
}

export function simplifyPointDistance(prev: StrokePoint | undefined, next: StrokePoint): boolean {
  if (!prev) return true;
  const dx = next[0] - prev[0];
  const dy = next[1] - prev[1];
  return dx * dx + dy * dy >= 1.5;
}
