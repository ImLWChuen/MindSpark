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
import { WhiteboardCanvas } from '../src/ui/whiteboard/WhiteboardCanvas.js';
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

  it('provides strictly 15 preset ink colours (no custom colour picker, recent row, or presets bar) and icon-only toolbar expanding on active/stylus hover', () => {
    expect(CALM_INK_SWATCHES).toHaveLength(15);
    expect(HIGHLIGHTER_SWATCHES.length).toBeGreaterThanOrEqual(5);

    class FakePointerEvent extends MouseEvent {
      pointerType: string;
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init);
        this.pointerType = init.pointerType ?? 'mouse';
      }
    }
    const origPointerEvent = window.PointerEvent;
    Object.defineProperty(window, 'PointerEvent', {
      configurable: true,
      value: FakePointerEvent,
    });

    try {
      render(
        <ToastProvider>
          <WhiteboardView />
        </ToastProvider>,
      );

      // No recent colours row, no custom colour picker, no preset pills, no Ink to Shape
      expect(screen.queryByLabelText('Custom ink colour')).toBeNull();
      expect(screen.queryByText('Recent')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Save current pen preset' })).toBeNull();
      expect(screen.queryByRole('button', { name: /Ink to Shape/i })).toBeNull();

      // Active tool shows full name; inactive tools are icon-only until hovered with mouse or Apple Pencil
      const penBtn = screen.getByRole('button', { name: 'Pen tool (P)' });
      const selectBtn = screen.getByRole('button', { name: 'Select tool (V)' });
      const themeBtn = screen.getByRole('button', { name: /Theme:/i });
      expect(penBtn.getAttribute('data-label-visible')).toBe('true');
      expect(selectBtn.getAttribute('data-label-visible')).toBe('false');
      expect(themeBtn.getAttribute('data-label-visible')).toBe('false');

      // Touch hover does NOT reveal label; Apple Pencil (pen) hover DOES reveal label
      fireEvent.pointerEnter(selectBtn, { pointerType: 'touch' });
      expect(selectBtn.getAttribute('data-label-visible')).toBe('false');

      fireEvent.pointerEnter(selectBtn, { pointerType: 'pen' });
      expect(selectBtn.getAttribute('data-label-visible')).toBe('true');
      fireEvent.pointerLeave(selectBtn);
      expect(selectBtn.getAttribute('data-label-visible')).toBe('false');

      // Verify all 15 named swatches + opacity control exist
      for (const swatch of CALM_INK_SWATCHES) {
        expect(screen.getByRole('button', { name: swatch.label })).toBeTruthy();
      }
      expect(screen.getByLabelText('Ink opacity')).toBeTruthy();

      // Switching to Highlighter reveals highlighter swatches
      fireEvent.click(screen.getByRole('button', { name: 'Highlighter tool (H)' }));
      expect(screen.getByRole('button', { name: 'Sunlit Yellow' })).toBeTruthy();
    } finally {
      Object.defineProperty(window, 'PointerEvent', {
        configurable: true,
        value: origPointerEvent,
      });
    }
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

  it('activates eraser stroke automatically when stylus barrel eraser button (buttons & 32) is pressed', () => {
    class FakeStylusPointerEvent extends MouseEvent {
      pointerType: string;
      pointerId: number;
      pressure: number;
      tiltX: number;
      tiltY: number;
      constructor(type: string, init: PointerEventInit & { tiltX?: number; tiltY?: number } = {}) {
        super(type, init);
        this.pointerType = init.pointerType ?? 'pen';
        this.pointerId = init.pointerId ?? 7;
        this.pressure = init.pressure ?? 0.6;
        this.tiltX = init.tiltX ?? 12;
        this.tiltY = init.tiltY ?? 8;
      }
    }
    const origPointerEvent = window.PointerEvent;
    Object.defineProperty(window, 'PointerEvent', {
      configurable: true,
      value: FakeStylusPointerEvent,
    });

    try {
      const onCommitStroke = vi.fn();
      render(
        <WhiteboardCanvas
          strokes={[]}
          objects={[]}
          tool="pen"
          selectSubMode="pointer"
          shapeKind="rectangle"
          stickyColor="butter"
          color="#2563EB"
          laserColor="#EF4444"
          opacity={1}
          sizePreset="medium"
          template="blank"
          theme="soft_cream"
          penOnly={false}
          viewport={{ zoom: 1, panX: 0, panY: 0 }}
          selection={[]}
          onViewportChange={vi.fn()}
          onSelectionChange={vi.fn()}
          onCommitStroke={onCommitStroke}
          onCommitObject={vi.fn()}
          onCommitSceneTransform={vi.fn()}
        />,
      );

      const canvas = screen.getByLabelText('Interactive classroom whiteboard canvas');
      fireEvent.pointerDown(canvas, {
        pointerType: 'pen',
        pointerId: 7,
        buttons: 32,
        clientX: 120,
        clientY: 140,
        pressure: 0.55,
      });
      fireEvent.pointerUp(canvas, {
        pointerType: 'pen',
        pointerId: 7,
        buttons: 0,
        clientX: 160,
        clientY: 160,
      });

      expect(onCommitStroke).toHaveBeenCalledTimes(1);
      expect(onCommitStroke.mock.calls[0][0].tool).toBe('eraser');
      expect(onCommitStroke.mock.calls[0][0].isPenInput).toBe(true);
    } finally {
      Object.defineProperty(window, 'PointerEvent', {
        configurable: true,
        value: origPointerEvent,
      });
    }
  });
});
