import { getStroke } from 'perfect-freehand';
import {
  BRUSH_SIZE_CONFIG,
  type BrushSizePreset,
  type StrokePoint,
  type WhiteboardDraft,
  type WhiteboardHistoryState,
  type WhiteboardStroke,
  type WhiteboardTemplate,
  type WhiteboardTool,
} from './whiteboardTypes.js';

export const WHITEBOARD_DRAFT_STORAGE_PREFIX = 'ms_whiteboard_draft_v1:';
export const WHITEBOARD_DRAFT_STORAGE_KEY = 'ms_whiteboard_draft_v1';
export const MAX_PERSISTED_STROKES = 300;
export const MAX_HISTORY_SNAPSHOTS = 40;

export function buildWhiteboardDraftKey(ownerAccountId: string, scopeKey: string): string {
  return `${WHITEBOARD_DRAFT_STORAGE_PREFIX}${ownerAccountId}:${scopeKey}`;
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
 * Palm rejection filter for drawing surfaces:
 * - Always accepts 'pen' (Apple Pencil / stylus) and 'mouse'
 * - Rejects 'touch' strokes when Pen-Only mode is active (toolbar taps remain unaffected)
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
  return cfg.pen;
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
    thinning: stroke.isPenInput ? 0.55 : 0.42,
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
): void {
  // Low-glare soft off-white paper comfortable on wall-mounted classroom smartboards
  ctx.save();
  ctx.fillStyle = '#FAFBFD';
  ctx.fillRect(0, 0, width, height);

  if (template === 'lined') {
    const rowHeight = 64;
    const startY = 56;
    for (let y = startY; y < height - 24; y += rowHeight) {
      // Top guide (subtle)
      ctx.beginPath();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.lineWidth = 1;
      ctx.setLineDash([]);
      ctx.moveTo(24, y - rowHeight * 0.5);
      ctx.lineTo(width - 24, y - rowHeight * 0.5);
      ctx.stroke();

      // Dashed handwriting midline
      ctx.beginPath();
      ctx.strokeStyle = 'rgba(37, 99, 235, 0.24)';
      ctx.lineWidth = 1;
      ctx.setLineDash([6, 6]);
      ctx.moveTo(24, y - rowHeight * 0.25);
      ctx.lineTo(width - 24, y - rowHeight * 0.25);
      ctx.stroke();

      // Primary baseline
      ctx.beginPath();
      ctx.strokeStyle = 'rgba(100, 116, 139, 0.42)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([]);
      ctx.moveTo(24, y);
      ctx.lineTo(width - 24, y);
      ctx.stroke();
    }
  } else if (template === 'dot-grid') {
    const spacing = 28;
    ctx.fillStyle = 'rgba(100, 116, 139, 0.34)';
    for (let y = spacing; y < height; y += spacing) {
      for (let x = spacing; x < width; x += spacing) {
        ctx.beginPath();
        ctx.arc(x, y, 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (template === 'ten-frame') {
    // Two calm 5x2 numeracy frames centered in the canvas
    const cols = 5;
    const rows = 2;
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
      ctx.strokeStyle = 'rgba(37, 99, 235, 0.42)';
      ctx.fillStyle = 'rgba(239, 246, 255, 0.42)';
      ctx.lineWidth = 2;
      ctx.fillRect(originX, topY, frameW, frameH);
      ctx.strokeRect(originX, topY, frameW, frameH);

      ctx.strokeStyle = 'rgba(100, 116, 139, 0.45)';
      ctx.lineWidth = 1.5;
      for (let c = 1; c < cols; c += 1) {
        const x = originX + c * cellSize;
        ctx.beginPath();
        ctx.moveTo(x, topY);
        ctx.lineTo(x, topY + frameH);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(originX, topY + cellSize);
      ctx.lineTo(originX + frameW, topY + cellSize);
      ctx.stroke();
    };

    drawFrame(originY);
    if (originY + frameH + frameGap + frameH <= height - 16) {
      drawFrame(originY + frameH + frameGap);
    }
  }

  ctx.restore();
}

export function renderStrokeOnInkContext(
  ctx: CanvasRenderingContext2D,
  stroke: WhiteboardStroke,
): void {
  const outline = buildStrokeOutline(stroke);
  if (outline.length === 0) return;
  const pathData = getSvgPathFromStroke(outline);
  if (!pathData) return;

  ctx.save();
  if (stroke.tool === 'eraser') {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = 'rgba(0, 0, 0, 1)';
  } else if (stroke.tool === 'highlighter') {
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = stroke.color;
  } else {
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = stroke.color;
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

export function createHistoryState(
  initialStrokes: WhiteboardStroke[] = [],
): WhiteboardHistoryState {
  // Retain the full live board drawing without truncating older strokes
  return {
    strokes: [...initialStrokes],
    redoStack: [],
    clearedSnapshot: null,
  };
}

export function pushStroke(
  state: WhiteboardHistoryState,
  stroke: WhiteboardStroke,
): WhiteboardHistoryState {
  // Keep complete live board history; draft storage cap applies only on serialization
  return {
    strokes: [...state.strokes, stroke],
    redoStack: [],
    clearedSnapshot: null,
  };
}

export function undoStroke(state: WhiteboardHistoryState): WhiteboardHistoryState {
  if (state.strokes.length === 0) return state;
  const nextStrokes = state.strokes.slice(0, -1);
  return {
    strokes: nextStrokes,
    redoStack: [state.strokes, ...state.redoStack].slice(0, MAX_HISTORY_SNAPSHOTS),
    clearedSnapshot: null,
  };
}

export function redoStroke(state: WhiteboardHistoryState): WhiteboardHistoryState {
  if (state.redoStack.length === 0) return state;
  const [restored, ...remainingRedo] = state.redoStack;
  return {
    strokes: restored,
    redoStack: remainingRedo,
    clearedSnapshot: null,
  };
}

export function clearBoard(state: WhiteboardHistoryState): WhiteboardHistoryState {
  if (state.strokes.length === 0) return state;
  return {
    strokes: [],
    redoStack: [],
    clearedSnapshot: state.strokes,
  };
}

export function restoreClearedBoard(state: WhiteboardHistoryState): WhiteboardHistoryState {
  if (!state.clearedSnapshot || state.clearedSnapshot.length === 0) return state;
  return {
    strokes: state.clearedSnapshot,
    redoStack: [],
    clearedSnapshot: null,
  };
}

export function saveWhiteboardDraft(
  strokes: WhiteboardStroke[],
  template: WhiteboardTemplate,
  ownerAccountId = 'default',
  scopeKey = 'educator',
): void {
  try {
    const draft: WhiteboardDraft = {
      version: 1,
      ownerAccountId,
      scopeKey,
      template,
      strokes: strokes.slice(-MAX_PERSISTED_STROKES),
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
      parsed.version !== 1 ||
      !Array.isArray(parsed.strokes) ||
      parsed.ownerAccountId !== ownerAccountId ||
      parsed.scopeKey !== scopeKey
    ) {
      return null;
    }
    const validTemplates: WhiteboardTemplate[] = ['blank', 'lined', 'dot-grid', 'ten-frame'];
    const template: WhiteboardTemplate = validTemplates.includes(
      parsed.template as WhiteboardTemplate,
    )
      ? (parsed.template as WhiteboardTemplate)
      : 'blank';
    return {
      version: 1,
      ownerAccountId,
      scopeKey,
      template,
      strokes: parsed.strokes.slice(-MAX_PERSISTED_STROKES),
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
