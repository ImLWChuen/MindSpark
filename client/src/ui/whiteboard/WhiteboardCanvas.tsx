import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { prefersReducedMotion } from '@ui/motion/index.js';
import {
  getBrushPixelSize,
  normalizePointerPressure,
  renderStrokeOnInkContext,
  renderTemplateBackground,
  shouldAcceptStrokePointer,
  simplifyPointDistance,
} from './whiteboardEngine.js';
import type {
  BrushSizePreset,
  StrokePoint,
  WhiteboardStroke,
  WhiteboardTemplate,
  WhiteboardTool,
} from './whiteboardTypes.js';

export interface WhiteboardCanvasHandle {
  exportPngDataUrl: () => string | null;
}

interface WhiteboardCanvasProps {
  strokes: WhiteboardStroke[];
  tool: WhiteboardTool;
  color: string;
  sizePreset: BrushSizePreset;
  template: WhiteboardTemplate;
  penOnly: boolean;
  onPenDetected?: () => void;
  onCommitStroke: (stroke: WhiteboardStroke) => void;
}

interface LaserPoint {
  x: number;
  y: number;
  at: number;
}

const LASER_FADE_MS = 1400;

export const WhiteboardCanvas = forwardRef<WhiteboardCanvasHandle, WhiteboardCanvasProps>(
  function WhiteboardCanvas(
    { strokes, tool, color, sizePreset, template, penOnly, onPenDetected, onCommitStroke },
    ref,
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const inkCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const sizeRef = useRef<{ width: number; height: number; dpr: number }>({
      width: 960,
      height: 540,
      dpr: 1,
    });

    const activePointerIdRef = useRef<number | null>(null);
    const activeStrokeRef = useRef<WhiteboardStroke | null>(null);
    const laserPointsRef = useRef<LaserPoint[]>([]);
    const rafIdRef = useRef<number | null>(null);
    const drawFrameRef = useRef<() => void>(() => {});
    const [eraserCursor, setEraserCursor] = useState<{ x: number; y: number } | null>(null);

    const drawFrame = useCallback(() => {
      rafIdRef.current = null;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const { width, height, dpr } = sizeRef.current;

      // Ensure offscreen ink buffer matches visible canvas size so eraser only removes ink
      if (!inkCanvasRef.current && typeof document !== 'undefined') {
        inkCanvasRef.current = document.createElement('canvas');
      }
      const inkCanvas = inkCanvasRef.current;
      if (inkCanvas) {
        const targetW = Math.max(1, Math.round(width * dpr));
        const targetH = Math.max(1, Math.round(height * dpr));
        if (inkCanvas.width !== targetW || inkCanvas.height !== targetH) {
          inkCanvas.width = targetW;
          inkCanvas.height = targetH;
        }
        const inkCtx = inkCanvas.getContext('2d');
        if (inkCtx) {
          inkCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
          inkCtx.clearRect(0, 0, width, height);
          for (const stroke of strokes) {
            renderStrokeOnInkContext(inkCtx, stroke);
          }
          if (activeStrokeRef.current) {
            renderStrokeOnInkContext(inkCtx, activeStrokeRef.current);
          }
        }
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderTemplateBackground(ctx, width, height, template);

      if (inkCanvas) {
        ctx.drawImage(inkCanvas, 0, 0, width, height);
      }

      // Render calm laser pointer trail (fades smoothly over ~1.4s; static dot if reduced-motion)
      const now = performance.now();
      const reduced = prefersReducedMotion();
      const activeLaser = laserPointsRef.current.filter((p) => now - p.at < LASER_FADE_MS);
      laserPointsRef.current = activeLaser;

      if (activeLaser.length > 0) {
        ctx.save();
        if (reduced) {
          const head = activeLaser[activeLaser.length - 1];
          ctx.fillStyle = 'rgba(225, 29, 72, 0.85)';
          ctx.beginPath();
          ctx.arc(head.x, head.y, 7, 0, Math.PI * 2);
          ctx.fill();
        } else {
          for (let i = 1; i < activeLaser.length; i += 1) {
            const p0 = activeLaser[i - 1];
            const p1 = activeLaser[i];
            const age = (now - p1.at) / LASER_FADE_MS;
            const alpha = Math.max(0, 1 - age) * 0.78;
            ctx.strokeStyle = `rgba(225, 29, 72, ${alpha.toFixed(3)})`;
            ctx.lineWidth = Math.max(2, (1 - age) * 7);
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(p0.x, p0.y);
            ctx.lineTo(p1.x, p1.y);
            ctx.stroke();
          }
          const head = activeLaser[activeLaser.length - 1];
          const headAge = (now - head.at) / LASER_FADE_MS;
          const headAlpha = Math.max(0, 1 - headAge);
          ctx.fillStyle = `rgba(225, 29, 72, ${headAlpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(head.x, head.y, 6, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        // Keep animating while laser trail is still fading, always invoking the latest drawFrame
        rafIdRef.current = window.requestAnimationFrame(() => drawFrameRef.current());
      }
    }, [strokes, template]);

    drawFrameRef.current = drawFrame;

    const scheduleDraw = useCallback(() => {
      if (rafIdRef.current !== null) return;
      rafIdRef.current = window.requestAnimationFrame(() => drawFrameRef.current());
    }, []);

    useEffect(() => {
      scheduleDraw();
    }, [drawFrame, scheduleDraw]);

    // ResizeObserver for crisp DPR rendering across Retina iPads and 4K classroom smartboards
    useEffect(() => {
      const container = containerRef.current;
      const canvas = canvasRef.current;
      if (!container || !canvas) return;

      const syncCanvasDimensions = () => {
        // Measure content box (clientWidth/clientHeight) rather than border box so borders never cause growth loops
        const width = Math.max(280, Math.round(container.clientWidth));
        const height = Math.max(260, Math.round(container.clientHeight));
        const dpr = Math.min(window.devicePixelRatio || 1, 3);
        const prev = sizeRef.current;
        if (prev.width === width && prev.height === height && prev.dpr === dpr) {
          return;
        }
        sizeRef.current = { width, height, dpr };
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        scheduleDraw();
      };

      syncCanvasDimensions();

      if (typeof ResizeObserver !== 'undefined') {
        const observer = new ResizeObserver(syncCanvasDimensions);
        observer.observe(container);
        return () => observer.disconnect();
      }
      window.addEventListener('resize', syncCanvasDimensions);
      return () => window.removeEventListener('resize', syncCanvasDimensions);
    }, [scheduleDraw]);

    // Scoped non-passive touchmove preventDefault on the canvas only (iPadOS Safari bounce + Scribble mitigation)
    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const preventTouchScroll = (e: TouchEvent) => {
        e.preventDefault();
      };
      canvas.addEventListener('touchmove', preventTouchScroll, { passive: false });
      return () => {
        canvas.removeEventListener('touchmove', preventTouchScroll);
      };
    }, []);

    useEffect(() => {
      return () => {
        if (rafIdRef.current !== null) {
          window.cancelAnimationFrame(rafIdRef.current);
        }
      };
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        exportPngDataUrl: () => {
          drawFrame();
          const canvas = canvasRef.current;
          if (!canvas) return null;
          try {
            return canvas.toDataURL('image/png');
          } catch {
            return null;
          }
        },
      }),
      [drawFrame],
    );

    function toCanvasPoint(
      clientX: number,
      clientY: number,
      pressure: number | undefined,
      pointerType: string,
    ): StrokePoint {
      const canvas = canvasRef.current;
      if (!canvas) return [clientX, clientY, normalizePointerPressure(pressure, pointerType)];
      const rect = canvas.getBoundingClientRect();
      return [
        clientX - rect.left,
        clientY - rect.top,
        normalizePointerPressure(pressure, pointerType),
      ];
    }

    function handlePointerDown(e: ReactPointerEvent<HTMLCanvasElement>) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      // Ignore secondary pointers while an active stroke is already in progress
      if (activePointerIdRef.current !== null && activePointerIdRef.current !== e.pointerId) {
        return;
      }

      if (e.pointerType === 'pen') {
        onPenDetected?.();
      }

      if (!shouldAcceptStrokePointer(e.pointerType, penOnly)) {
        return;
      }

      e.preventDefault();
      activePointerIdRef.current = e.pointerId;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failure in jsdom
      }

      const pt = toCanvasPoint(e.clientX, e.clientY, e.pressure, e.pointerType);

      if (tool === 'laser') {
        laserPointsRef.current.push({ x: pt[0], y: pt[1], at: performance.now() });
        scheduleDraw();
        return;
      }

      if (tool === 'eraser') {
        setEraserCursor({ x: pt[0], y: pt[1] });
      }

      const strokeId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `stroke-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;

      activeStrokeRef.current = {
        id: strokeId,
        tool,
        color,
        size: getBrushPixelSize(tool, sizePreset),
        isPenInput: e.pointerType === 'pen',
        points: [pt],
      };
      scheduleDraw();
    }

    function handlePointerMove(e: ReactPointerEvent<HTMLCanvasElement>) {
      if (tool === 'eraser' && e.pointerType !== 'touch') {
        const pt = toCanvasPoint(e.clientX, e.clientY, e.pressure, e.pointerType);
        setEraserCursor({ x: pt[0], y: pt[1] });
      }

      if (activePointerIdRef.current !== e.pointerId) return;
      e.preventDefault();

      // Use high-frequency coalesced events when available (Apple Pencil / 120Hz ProMotion)
      const nativeEvent = e.nativeEvent as PointerEvent & {
        getCoalescedEvents?: () => PointerEvent[];
      };
      const samples: Array<{ clientX: number; clientY: number; pressure: number }> =
        typeof nativeEvent.getCoalescedEvents === 'function'
          ? nativeEvent.getCoalescedEvents()
          : [nativeEvent];
      const effectiveSamples = samples.length > 0 ? samples : [nativeEvent];

      if (tool === 'laser') {
        const now = performance.now();
        for (const s of effectiveSamples) {
          const pt = toCanvasPoint(s.clientX, s.clientY, s.pressure, e.pointerType);
          laserPointsRef.current.push({ x: pt[0], y: pt[1], at: now });
        }
        scheduleDraw();
        return;
      }

      const current = activeStrokeRef.current;
      if (!current) return;

      for (const s of effectiveSamples) {
        const pt = toCanvasPoint(s.clientX, s.clientY, s.pressure, e.pointerType);
        const last = current.points[current.points.length - 1];
        if (simplifyPointDistance(last, pt)) {
          current.points.push(pt);
        }
      }
      scheduleDraw();
    }

    function finishPointer(e: ReactPointerEvent<HTMLCanvasElement>) {
      if (activePointerIdRef.current !== e.pointerId) return;
      activePointerIdRef.current = null;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }

      const finished = activeStrokeRef.current;
      activeStrokeRef.current = null;
      if (finished && finished.points.length > 0) {
        onCommitStroke(finished);
      }
      scheduleDraw();
    }

    const eraserDiameter = getBrushPixelSize('eraser', sizePreset);

    return (
      <div
        ref={containerRef}
        className={`ms-wb-stage ${tool === 'eraser' ? 'ms-wb-stage--eraser' : ''}`}
        data-no-ptr="true"
      >
        <canvas
          ref={canvasRef}
          className="ms-wb-canvas"
          aria-label="Interactive classroom whiteboard canvas"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishPointer}
          onPointerCancel={finishPointer}
          onPointerLeave={() => setEraserCursor(null)}
        />

        {strokes.length === 0 && (
          <div className="ms-wb-empty-hint" aria-hidden="true">
            Draw with mouse, touch, or Apple Pencil
          </div>
        )}

        {tool === 'eraser' && eraserCursor && (
          <div
            className="ms-wb-eraser-ring"
            aria-hidden="true"
            style={{
              width: `${eraserDiameter}px`,
              height: `${eraserDiameter}px`,
              transform: `translate3d(${eraserCursor.x - eraserDiameter / 2}px, ${
                eraserCursor.y - eraserDiameter / 2
              }px, 0)`,
            }}
          />
        )}
      </div>
    );
  },
);
