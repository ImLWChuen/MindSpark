import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SensoryVisualTheme } from '@shared/models/index.js';
import { ToastProvider } from '../src/ui/motion/index.js';
import {
  computeTiltMultiplier,
  createHistoryState,
  deleteSelectionFromScene,
  duplicateSelectionInScene,
  findElementsInLasso,
  findElementsInMarquee,
  findTopElementAtPoint,
  pushBoardObject,
  pushStroke,
  recognizeInkShape,
  redoStroke,
  renderTemplateBackground,
  shiftSelectionLayer,
  undoStroke,
  WHITEBOARD_THEME_STORAGE_KEY,
} from '../src/ui/whiteboard/index.js';
import {
  scaleSelectionToBounds,
  translateSelection,
} from '../src/ui/whiteboard/whiteboardEngine.js';
import {
  CALM_INK_SWATCHES,
  HIGHLIGHTER_SWATCHES,
  TEMPLATE_OPTIONS,
  WHITEBOARD_THEME_OPTIONS,
  type StrokePoint,
  type WhiteboardShapeObject,
  type WhiteboardStroke,
} from '../src/ui/whiteboard/whiteboardTypes.js';
import { WhiteboardView } from '../src/ui/whiteboard/WhiteboardView.js';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

function makePolyPoints(
  vertices: Array<[number, number]>,
  samplesPerEdge = 6,
  close = true,
): StrokePoint[] {
  const pts: StrokePoint[] = [];
  const count = close ? vertices.length : vertices.length - 1;
  for (let i = 0; i < count; i += 1) {
    const a = vertices[i];
    const b = vertices[(i + 1) % vertices.length];
    for (let s = 0; s < samplesPerEdge; s += 1) {
      const t = s / samplesPerEdge;
      pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0.6]);
    }
  }
  if (close) pts.push([vertices[0][0], vertices[0][1], 0.6]);
  else pts.push([vertices[vertices.length - 1][0], vertices[vertices.length - 1][1], 0.6]);
  return pts;
}

function makePenStroke(id: string, points: StrokePoint[]): WhiteboardStroke {
  return {
    id,
    tool: 'pen',
    color: '#2563EB',
    size: 6,
    opacity: 1,
    isPenInput: true,
    points,
  };
}

describe('Upgraded Classroom Whiteboard (Object Canvas, 6 Themes, Stylus, Laser & Shapes)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(globalThis, 'localStorage', {
      value: createMemoryStorage(),
      configurable: true,
    });
    window.sessionStorage.clear();
  });

  it('provides 15 curated ink colours, separate highlighter palette, custom picker, and saved presets', () => {
    expect(CALM_INK_SWATCHES.length).toBeGreaterThanOrEqual(15);
    expect(HIGHLIGHTER_SWATCHES.length).toBeGreaterThanOrEqual(5);

    render(
      <ToastProvider>
        <WhiteboardView />
      </ToastProvider>,
    );

    // Custom ink colour picker & opacity slider appear contextually for Pen
    expect(screen.getByLabelText('Custom ink colour')).toBeTruthy();
    expect(screen.getByLabelText('Ink opacity')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save current pen preset' })).toBeTruthy();

    // Verify all 15 named swatches exist in Pen toolbar
    for (const swatch of CALM_INK_SWATCHES) {
      expect(screen.getByRole('button', { name: swatch.label })).toBeTruthy();
    }

    // Switching to Highlighter reveals highlighter swatches and updates opacity control
    fireEvent.click(screen.getByRole('button', { name: 'Highlighter tool (H)' }));
    expect(screen.getByRole('button', { name: 'Sunlit Yellow' })).toBeTruthy();
  });

  it('supports all 6 Visual Themes in standalone mode and locks to learnerTheme in learner sessions', () => {
    const { unmount } = render(
      <ToastProvider>
        <WhiteboardView />
      </ToastProvider>,
    );

    const view = screen.getByTestId('whiteboard-view');
    expect(view.getAttribute('data-sensory-theme')).toBe('soft_cream');

    fireEvent.click(screen.getByRole('button', { name: /Theme:/i }));
    for (const theme of WHITEBOARD_THEME_OPTIONS) {
      expect(screen.getByRole('button', { name: theme.label })).toBeTruthy();
    }

    fireEvent.click(screen.getByRole('button', { name: 'Dark Slate' }));
    expect(view.getAttribute('data-sensory-theme')).toBe('dark_slate');
    expect(globalThis.localStorage.getItem(WHITEBOARD_THEME_STORAGE_KEY)).toBe('dark_slate');
    unmount();

    // Learner session drawer locks to learnerTheme without overwriting standalone board theme
    const themesToCheck: SensoryVisualTheme[] = [
      'soft_cream',
      'dark_slate',
      'high_contrast',
      'protanopia',
      'deuteranopia',
      'tritanopia',
    ];
    for (const learnerTheme of themesToCheck) {
      const { unmount: unmountLearner } = render(
        <ToastProvider>
          <WhiteboardView mode="drawer" learnerTheme={learnerTheme} onCloseDrawer={vi.fn()} />
        </ToastProvider>,
      );
      const drawerBoard = screen.getByTestId('whiteboard-view');
      expect(drawerBoard.getAttribute('data-sensory-theme')).toBe(learnerTheme);
      expect(screen.queryByRole('button', { name: /Theme:/i })).toBeNull();
      unmountLearner();
    }
    expect(globalThis.localStorage.getItem(WHITEBOARD_THEME_STORAGE_KEY)).toBe('dark_slate');
  });

  it('recognizes circles, ovals, squares, rectangles, triangles, lines, arrows, pentagons, hexagons, and rejects handwriting', () => {
    // Circle
    const circlePts: StrokePoint[] = Array.from({ length: 36 }, (_, i) => {
      const a = (i / 35) * Math.PI * 2;
      return [200 + 60 * Math.cos(a), 200 + 60 * Math.sin(a), 0.6];
    });
    expect(recognizeInkShape(makePenStroke('c1', circlePts))?.shapeKind).toBe('circle');

    // Oval
    const ovalPts: StrokePoint[] = Array.from({ length: 36 }, (_, i) => {
      const a = (i / 35) * Math.PI * 2;
      return [200 + 110 * Math.cos(a), 200 + 50 * Math.sin(a), 0.6];
    });
    expect(recognizeInkShape(makePenStroke('o1', ovalPts))?.shapeKind).toBe('oval');

    // Square
    const squarePts = makePolyPoints([
      [100, 100],
      [200, 100],
      [200, 200],
      [100, 200],
    ]);
    expect(recognizeInkShape(makePenStroke('sq1', squarePts))?.shapeKind).toBe('square');

    // Rectangle
    const rectPts = makePolyPoints([
      [100, 100],
      [280, 100],
      [280, 180],
      [100, 180],
    ]);
    expect(recognizeInkShape(makePenStroke('r1', rectPts))?.shapeKind).toBe('rectangle');

    // Triangle
    const triPts = makePolyPoints([
      [160, 80],
      [240, 200],
      [80, 200],
    ]);
    expect(recognizeInkShape(makePenStroke('t1', triPts))?.shapeKind).toBe('triangle');

    // Line
    const linePts: StrokePoint[] = Array.from({ length: 12 }, (_, i) => [40 + i * 16, 120, 0.5]);
    expect(recognizeInkShape(makePenStroke('l1', linePts))?.shapeKind).toBe('line');

    // Arrow (shaft + barb)
    const arrowPts: StrokePoint[] = [
      ...Array.from({ length: 12 }, (_, i): StrokePoint => [50 + i * 15, 150, 0.5]),
      [195, 130, 0.5],
      [175, 118, 0.5],
    ];
    expect(recognizeInkShape(makePenStroke('a1', arrowPts))?.shapeKind).toBe('arrow');

    // Pentagon & Hexagon
    const poly = (sides: number): StrokePoint[] => {
      const verts: Array<[number, number]> = Array.from({ length: sides }, (_, i) => {
        const theta = -Math.PI / 2 + (i * 2 * Math.PI) / sides;
        return [200 + 80 * Math.cos(theta), 200 + 80 * Math.sin(theta)];
      });
      return makePolyPoints(verts, 5, true);
    };
    expect(recognizeInkShape(makePenStroke('p5', poly(5)))?.shapeKind).toBe('pentagon');
    expect(recognizeInkShape(makePenStroke('h6', poly(6)))?.shapeKind).toBe('hexagon');

    // Tiny stroke or open cursive wave must NOT trigger shape conversion
    const tinyDot: StrokePoint[] = [
      [10, 10, 0.5],
      [16, 14, 0.5],
      [18, 12, 0.5],
      [12, 11, 0.5],
    ];
    expect(recognizeInkShape(makePenStroke('tiny', tinyDot))).toBeNull();

    const cursiveWord: StrokePoint[] = Array.from({ length: 24 }, (_, i) => [
      30 + i * 9,
      140 + Math.sin(i * 1.4) * 28,
      0.5,
    ]);
    expect(recognizeInkShape(makePenStroke('cursive', cursiveWord))).toBeNull();
  });

  it('supports object selection, lasso/marquee, move, resize, duplicate, layering, and delete', () => {
    const stroke = makePenStroke('s1', [
      [40, 40, 0.6],
      [90, 80, 0.6],
    ]);
    const rectObj: WhiteboardShapeObject = {
      id: 'obj-rect',
      kind: 'shape',
      shapeKind: 'rectangle',
      x: 150,
      y: 120,
      width: 100,
      height: 80,
      strokeColor: '#7C3AED',
      strokeWidth: 4,
      opacity: 1,
      rotation: 0,
      zIndex: 2,
    };

    let state = createHistoryState();
    state = pushStroke(state, stroke);
    state = pushBoardObject(state, rectObj);

    const hit = findTopElementAtPoint(180, 150, state.strokes, state.objects);
    expect(hit).toEqual({ category: 'object', id: 'obj-rect' });

    const marqueeHits = findElementsInMarquee(
      { x: 20, y: 20, width: 250, height: 220 },
      state.strokes,
      state.objects,
    );
    expect(marqueeHits).toHaveLength(2);

    const lassoHits = findElementsInLasso(
      [
        [130, 100],
        [280, 100],
        [280, 230],
        [130, 230],
      ],
      state.strokes,
      state.objects,
    );
    expect(lassoHits).toEqual([{ category: 'object', id: 'obj-rect' }]);

    const moved = translateSelection(state.strokes, state.objects, lassoHits, 30, -20);
    expect(moved.objects[0].x).toBe(180);
    expect(moved.objects[0].y).toBe(100);

    const resized = scaleSelectionToBounds(
      moved.strokes,
      moved.objects,
      lassoHits,
      { x: 180, y: 100, width: 100, height: 80 },
      { x: 180, y: 100, width: 200, height: 160 },
    );
    expect(resized.objects[0].width).toBe(200);

    const dup = duplicateSelectionInScene(resized.strokes, resized.objects, lassoHits);
    expect(dup.snapshot.objects).toHaveLength(2);

    const layered = shiftSelectionLayer(
      dup.snapshot.strokes,
      dup.snapshot.objects,
      [{ category: 'stroke', id: 's1' }],
      'forward',
    );
    expect((layered.strokes[0].zIndex ?? 0) > layered.objects[0].zIndex).toBe(true);

    const deleted = deleteSelectionFromScene(layered.strokes, layered.objects, lassoHits);
    expect(deleted.objects).toHaveLength(1);

    // Undo / Redo across mixed strokes and objects
    let hist = pushBoardObject(pushStroke(createHistoryState(), stroke), rectObj);
    hist = undoStroke(hist);
    expect(hist.objects).toHaveLength(0);
    expect(hist.strokes).toHaveLength(1);
    hist = redoStroke(hist);
    expect(hist.objects).toHaveLength(1);
  });

  it('keeps laser pointer transient (never enters undo or exports) and scales tilt sensitivity cleanly', () => {
    expect(computeTiltMultiplier(0, 0)).toBe(1);
    expect(computeTiltMultiplier(30, 40)).toBeGreaterThan(1.1);

    render(
      <ToastProvider>
        <WhiteboardView />
      </ToastProvider>,
    );

    const undoBtn = screen.getByRole('button', { name: 'Undo last stroke' }) as HTMLButtonElement;
    expect(undoBtn.disabled).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Laser pointer (L)' }));
    expect(
      screen.getByText(/Fades automatically after release and is excluded from saved boards/i),
    ).toBeTruthy();

    // Selecting Ink to Shape toggles without affecting undo history
    const shapeMagicBtn = screen.getByRole('button', { name: /Ink to Shape/i });
    fireEvent.click(shapeMagicBtn);
    expect(shapeMagicBtn.getAttribute('aria-pressed')).toBe('true');
    expect(undoBtn.disabled).toBe(true);
  });

  it('renders all 9 background templates across all 6 visual themes without throwing', () => {
    const mockCtx = {
      save: () => {},
      restore: () => {},
      fillRect: () => {},
      strokeRect: () => {},
      beginPath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      arc: () => {},
      stroke: () => {},
      fill: () => {},
      fillText: () => {},
      setLineDash: () => {},
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      font: '',
      textAlign: 'center',
      textBaseline: 'top',
    } as unknown as CanvasRenderingContext2D;

    expect(TEMPLATE_OPTIONS.length).toBe(9);
    for (const theme of WHITEBOARD_THEME_OPTIONS) {
      for (const tpl of TEMPLATE_OPTIONS) {
        expect(() => renderTemplateBackground(mockCtx, 960, 540, tpl.id, theme.id)).not.toThrow();
      }
    }
  });
});
