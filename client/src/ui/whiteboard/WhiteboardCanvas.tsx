import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { SensoryVisualTheme } from '@shared/models/index.js';
import {
  getCoalescedPointerSamples,
  safeReleasePointerCapture,
  safeSetPointerCapture,
} from '@shared/utils/pointerCapabilities.js';
import { prefersReducedMotion } from '@ui/motion/index.js';
import {
  computeTiltMultiplier,
  findElementsInLasso,
  findElementsInMarquee,
  findTopElementAtPoint,
  generateWhiteboardId,
  getBrushPixelSize,
  getSelectionBoundingBox,
  normalizePointerPressure,
  renderBoardObject,
  renderStrokeOnInkContext,
  renderTemplateBackground,
  rotateSelectionByAngle,
  scaleSelectionToBounds,
  shouldAcceptStrokePointer,
  simplifyPointDistance,
  translateSelection,
  MIN_OBJECT_SIZE,
} from './whiteboardEngine.js';
import type {
  BrushSizePreset,
  ElementBounds,
  SelectSubMode,
  SelectionRef,
  StickyNoteColorId,
  StrokePoint,
  WhiteboardBoardObject,
  WhiteboardSceneSnapshot,
  WhiteboardShapeKind,
  WhiteboardShapeObject,
  WhiteboardStickyObject,
  WhiteboardStroke,
  WhiteboardTemplate,
  WhiteboardTextObject,
  WhiteboardTool,
} from './whiteboardTypes.js';

export interface WhiteboardCanvasHandle {
  exportPngDataUrl: () => string | null;
}

export interface WhiteboardViewport {
  zoom: number;
  panX: number;
  panY: number;
}

interface WhiteboardCanvasProps {
  strokes: WhiteboardStroke[];
  objects: WhiteboardBoardObject[];
  tool: WhiteboardTool;
  selectSubMode: SelectSubMode;
  shapeKind: WhiteboardShapeKind;
  stickyColor: StickyNoteColorId;
  color: string;
  laserColor: string;
  opacity: number;
  sizePreset: BrushSizePreset;
  template: WhiteboardTemplate;
  theme: SensoryVisualTheme;
  penOnly: boolean;
  viewport: WhiteboardViewport;
  selection: SelectionRef[];
  onViewportChange: (next: WhiteboardViewport) => void;
  onSelectionChange: (next: SelectionRef[]) => void;
  onPenDetected?: () => void;
  onCommitStroke: (stroke: WhiteboardStroke) => void;
  onCommitObject: (obj: WhiteboardBoardObject) => void;
  onCommitSceneTransform: (snapshot: WhiteboardSceneSnapshot) => void;
  onOpenInlineEdit?: (obj: WhiteboardTextObject | WhiteboardStickyObject) => void;
  onStatusAnnounce?: (msg: string) => void;
}

interface LaserPoint {
  x: number;
  y: number;
  at: number;
}

type HandleId = 'nw' | 'ne' | 'sw' | 'se' | 'rotate';

type DragInteraction =
  | {
      kind: 'draw';
      stroke: WhiteboardStroke;
    }
  | {
      kind: 'laser';
    }
  | {
      kind: 'shape-draw';
      startX: number;
      startY: number;
      currentX: number;
      currentY: number;
    }
  | {
      kind: 'pan';
      startScreenX: number;
      startScreenY: number;
      initialPanX: number;
      initialPanY: number;
    }
  | {
      kind: 'move';
      lastWorldX: number;
      lastWorldY: number;
      baseSnapshot: WhiteboardSceneSnapshot;
      moved: boolean;
    }
  | {
      kind: 'resize';
      handle: Exclude<HandleId, 'rotate'>;
      initialBounds: ElementBounds;
      baseSnapshot: WhiteboardSceneSnapshot;
    }
  | {
      kind: 'rotate';
      centerX: number;
      centerY: number;
      startAngle: number;
      baseSnapshot: WhiteboardSceneSnapshot;
    }
  | {
      kind: 'marquee';
      startX: number;
      startY: number;
      currentX: number;
      currentY: number;
    }
  | {
      kind: 'lasso';
      points: Array<[number, number]>;
    };

const LASER_FADE_MS = 1200;
const HANDLE_HIT_RADIUS_PX = 20;

export const WhiteboardCanvas = forwardRef<WhiteboardCanvasHandle, WhiteboardCanvasProps>(
  function WhiteboardCanvas(
    {
      strokes,
      objects,
      tool,
      selectSubMode,
      shapeKind,
      stickyColor,
      color,
      laserColor,
      opacity,
      sizePreset,
      template,
      theme,
      penOnly,
      viewport,
      selection,
      onViewportChange,
      onSelectionChange,
      onPenDetected,
      onCommitStroke,
      onCommitObject,
      onCommitSceneTransform,
      onOpenInlineEdit,
      onStatusAnnounce,
    },
    ref,
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const inkCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
    const sizeRef = useRef<{ width: number; height: number; dpr: number }>({
      width: 960,
      height: 540,
      dpr: 1,
    });

    const activePointersRef = useRef<
      Map<number, { clientX: number; clientY: number; pointerType: string }>
    >(new Map());
    const pinchRef = useRef<{
      initialDist: number;
      initialMidX: number;
      initialMidY: number;
      initialZoom: number;
      initialPanX: number;
      initialPanY: number;
    } | null>(null);

    const primaryPointerIdRef = useRef<number | null>(null);
    const interactionRef = useRef<DragInteraction | null>(null);
    const previewSceneRef = useRef<WhiteboardSceneSnapshot | null>(null);
    const laserPointsRef = useRef<LaserPoint[]>([]);
    const exportingRef = useRef<boolean>(false);
    const rafIdRef = useRef<number | null>(null);
    const drawFrameRef = useRef<() => void>(() => {});
    const eraserCursorElRef = useRef<HTMLDivElement | null>(null);
    const stylusHoverElRef = useRef<HTMLDivElement | null>(null);

    const eraserDiameter = getBrushPixelSize('eraser', sizePreset) * viewport.zoom;
    const hoverDiameter = Math.max(
      8,
      Math.min(
        28,
        getBrushPixelSize(
          tool === 'highlighter' ? 'highlighter' : tool === 'laser' ? 'laser' : 'pen',
          sizePreset,
        ) * viewport.zoom,
      ),
    );

    const updateEraserCursorDom = useCallback((pos: { x: number; y: number } | null) => {
      const el = eraserCursorElRef.current;
      if (!el) return;
      if (!pos) {
        el.style.display = 'none';
        return;
      }
      el.style.display = 'block';
      // Percentage centering keeps the cursor centered if zoom changes diameter without a pointermove
      el.style.transform = `translate3d(${pos.x}px, ${pos.y}px, 0) translate(-50%, -50%)`;
    }, []);

    const updateStylusHoverDom = useCallback((pos: { x: number; y: number } | null) => {
      const el = stylusHoverElRef.current;
      if (!el) return;
      if (!pos) {
        el.style.display = 'none';
        return;
      }
      el.style.display = 'block';
      el.style.transform = `translate3d(${pos.x}px, ${pos.y}px, 0) translate(-50%, -50%)`;
    }, []);

    useEffect(() => {
      if (tool !== 'eraser') {
        updateEraserCursorDom(null);
      } else {
        updateStylusHoverDom(null);
      }
    }, [tool, updateEraserCursorDom, updateStylusHoverDom]);

    // Clear transient laser trails immediately whenever switching away from Laser or unmounting
    useEffect(() => {
      if (tool !== 'laser') {
        laserPointsRef.current = [];
      }
    }, [tool]);

    // Preload images for crisp synchronous canvas drawing
    useEffect(() => {
      let needsRedraw = false;
      for (const obj of objects) {
        if (obj.kind === 'image' && !imageCacheRef.current.has(obj.dataUrl)) {
          const img = new Image();
          img.onload = () => {
            drawFrameRef.current();
          };
          img.src = obj.dataUrl;
          imageCacheRef.current.set(obj.dataUrl, img);
          needsRedraw = true;
        }
      }
      if (needsRedraw && rafIdRef.current === null) {
        rafIdRef.current = window.requestAnimationFrame(() => drawFrameRef.current());
      }
    }, [objects]);

    const screenToWorld = useCallback(
      (clientX: number, clientY: number): [number, number] => {
        const canvas = canvasRef.current;
        const rect = canvas ? canvas.getBoundingClientRect() : { left: 0, top: 0 };
        const sx = clientX - rect.left;
        const sy = clientY - rect.top;
        return [(sx - viewport.panX) / viewport.zoom, (sy - viewport.panY) / viewport.zoom];
      },
      [viewport],
    );

    const drawFrame = useCallback(() => {
      rafIdRef.current = null;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const { width, height, dpr } = sizeRef.current;
      const activeScene = previewSceneRef.current ?? { strokes, objects };

      // Render strokes on an offscreen ink buffer so Eraser only erases strokes, never template lines or objects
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
          inkCtx.save();
          inkCtx.translate(viewport.panX, viewport.panY);
          inkCtx.scale(viewport.zoom, viewport.zoom);
          for (const stroke of activeScene.strokes) {
            renderStrokeOnInkContext(inkCtx, stroke, theme);
          }
          if (interactionRef.current?.kind === 'draw') {
            renderStrokeOnInkContext(inkCtx, interactionRef.current.stroke, theme);
          }
          inkCtx.restore();
        }
      }

      // 1. Background theme + template
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderTemplateBackground(ctx, width, height, template, theme);

      // 2. Render objects with lower z-index behind ink strokes, or composite strokes cleanly
      const minStrokeZ = activeScene.strokes.reduce(
        (min, s, i) => Math.min(min, s.zIndex ?? i + 1),
        Infinity,
      );
      const backObjects = activeScene.objects
        .filter((o) => o.zIndex < minStrokeZ)
        .sort((a, b) => a.zIndex - b.zIndex);
      const frontObjects = activeScene.objects
        .filter((o) => o.zIndex >= minStrokeZ)
        .sort((a, b) => a.zIndex - b.zIndex);

      if (backObjects.length > 0) {
        ctx.save();
        ctx.translate(viewport.panX, viewport.panY);
        ctx.scale(viewport.zoom, viewport.zoom);
        for (const obj of backObjects) {
          renderBoardObject(ctx, obj, theme, imageCacheRef.current);
        }
        ctx.restore();
      }

      // 3. Composite ink strokes layer
      if (inkCanvas) {
        ctx.drawImage(inkCanvas, 0, 0, width, height);
      }

      // 4. Render foreground objects & live shape preview
      ctx.save();
      ctx.translate(viewport.panX, viewport.panY);
      ctx.scale(viewport.zoom, viewport.zoom);
      for (const obj of frontObjects) {
        renderBoardObject(ctx, obj, theme, imageCacheRef.current);
      }

      if (interactionRef.current?.kind === 'shape-draw') {
        const s = interactionRef.current;
        const previewShape: WhiteboardShapeObject = {
          id: 'preview-shape',
          kind: 'shape',
          shapeKind,
          x: Math.min(s.startX, s.currentX),
          y: Math.min(s.startY, s.currentY),
          width: Math.max(8, Math.abs(s.currentX - s.startX)),
          height: Math.max(8, Math.abs(s.currentY - s.startY)),
          strokeColor: color,
          strokeWidth: getBrushPixelSize('shape', sizePreset),
          opacity,
          rotation: 0,
          zIndex: 9999,
        };
        if (shapeKind === 'square' || shapeKind === 'circle') {
          const side = Math.max(previewShape.width, previewShape.height);
          previewShape.width = side;
          previewShape.height = side;
        }
        renderBoardObject(ctx, previewShape, theme, imageCacheRef.current);
      }

      // 5. Selection handles, marquee, & lasso (excluded from PNG exports)
      if (!exportingRef.current) {
        if (interactionRef.current?.kind === 'marquee') {
          const m = interactionRef.current;
          const rx = Math.min(m.startX, m.currentX);
          const ry = Math.min(m.startY, m.currentY);
          const rw = Math.abs(m.currentX - m.startX);
          const rh = Math.abs(m.currentY - m.startY);
          ctx.save();
          ctx.fillStyle = 'rgba(37, 99, 235, 0.1)';
          ctx.strokeStyle = '#2563EB';
          ctx.lineWidth = 1.5 / viewport.zoom;
          ctx.setLineDash([6 / viewport.zoom, 4 / viewport.zoom]);
          ctx.fillRect(rx, ry, rw, rh);
          ctx.strokeRect(rx, ry, rw, rh);
          ctx.restore();
        }

        if (interactionRef.current?.kind === 'lasso' && interactionRef.current.points.length > 1) {
          const pts = interactionRef.current.points;
          ctx.save();
          ctx.strokeStyle = '#7C3AED';
          ctx.fillStyle = 'rgba(124, 58, 237, 0.08)';
          ctx.lineWidth = 2 / viewport.zoom;
          ctx.setLineDash([6 / viewport.zoom, 4 / viewport.zoom]);
          ctx.beginPath();
          ctx.moveTo(pts[0][0], pts[0][1]);
          for (let i = 1; i < pts.length; i += 1) {
            ctx.lineTo(pts[i][0], pts[i][1]);
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }

        const selBox = getSelectionBoundingBox(selection, activeScene.strokes, activeScene.objects);
        if (selBox && tool === 'select') {
          ctx.save();
          ctx.strokeStyle = '#2563EB';
          ctx.lineWidth = 2 / viewport.zoom;
          ctx.setLineDash([5 / viewport.zoom, 4 / viewport.zoom]);
          ctx.strokeRect(selBox.x, selBox.y, selBox.width, selBox.height);
          ctx.setLineDash([]);

          // Corner resize handles
          const handleR = 6 / viewport.zoom;
          const corners: Array<[number, number]> = [
            [selBox.x, selBox.y],
            [selBox.x + selBox.width, selBox.y],
            [selBox.x, selBox.y + selBox.height],
            [selBox.x + selBox.width, selBox.y + selBox.height],
          ];
          for (const [hx, hy] of corners) {
            ctx.fillStyle = '#FFFFFF';
            ctx.strokeStyle = '#2563EB';
            ctx.lineWidth = 2 / viewport.zoom;
            ctx.beginPath();
            ctx.arc(hx, hy, handleR, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }

          // Top rotation handle
          const rotX = selBox.x + selBox.width / 2;
          const rotY = selBox.y - 24 / viewport.zoom;
          ctx.beginPath();
          ctx.strokeStyle = '#7C3AED';
          ctx.moveTo(rotX, selBox.y);
          ctx.lineTo(rotX, rotY);
          ctx.stroke();
          ctx.fillStyle = '#7C3AED';
          ctx.beginPath();
          ctx.arc(rotX, rotY, handleR, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      ctx.restore();

      // 6. Transient Laser Pointer (excluded from exports & undo stack)
      if (!exportingRef.current) {
        const now = performance.now();
        const reduced = prefersReducedMotion();
        const activeLaser = laserPointsRef.current.filter((p) => now - p.at < LASER_FADE_MS);
        laserPointsRef.current = activeLaser;

        if (activeLaser.length > 0) {
          ctx.save();
          ctx.translate(viewport.panX, viewport.panY);
          ctx.scale(viewport.zoom, viewport.zoom);
          if (reduced) {
            const head = activeLaser[activeLaser.length - 1];
            ctx.fillStyle = laserColor;
            ctx.beginPath();
            ctx.arc(head.x, head.y, 7 / viewport.zoom, 0, Math.PI * 2);
            ctx.fill();
          } else {
            for (let i = 1; i < activeLaser.length; i += 1) {
              const p0 = activeLaser[i - 1];
              const p1 = activeLaser[i];
              const age = (now - p1.at) / LASER_FADE_MS;
              const alpha = Math.max(0, 1 - age) * 0.85;
              ctx.globalAlpha = alpha;
              ctx.strokeStyle = laserColor;
              ctx.lineWidth = Math.max(2, (1 - age) * 8) / viewport.zoom;
              ctx.lineCap = 'round';
              ctx.beginPath();
              ctx.moveTo(p0.x, p0.y);
              ctx.lineTo(p1.x, p1.y);
              ctx.stroke();
            }
            const head = activeLaser[activeLaser.length - 1];
            const headAge = (now - head.at) / LASER_FADE_MS;
            ctx.globalAlpha = Math.max(0, 1 - headAge);
            ctx.fillStyle = laserColor;
            ctx.beginPath();
            ctx.arc(head.x, head.y, 6.5 / viewport.zoom, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = Math.max(0, 1 - headAge) * 0.3;
            ctx.beginPath();
            ctx.arc(head.x, head.y, 13 / viewport.zoom, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();

          rafIdRef.current = window.requestAnimationFrame(() => drawFrameRef.current());
        }
      }
    }, [
      strokes,
      objects,
      template,
      theme,
      viewport,
      selection,
      tool,
      shapeKind,
      color,
      sizePreset,
      opacity,
      laserColor,
    ]);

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

    // Scoped non-passive touchmove + wheel preventDefault so pinch/pan never scrolls page on iPad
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
          exportingRef.current = true;
          try {
            drawFrame();
            const canvas = canvasRef.current;
            if (!canvas) return null;
            return canvas.toDataURL('image/png');
          } catch {
            return null;
          } finally {
            exportingRef.current = false;
            scheduleDraw();
          }
        },
      }),
      [drawFrame, scheduleDraw],
    );

    function hitTestHandle(worldX: number, worldY: number): HandleId | null {
      if (tool !== 'select' || selection.length === 0) return null;
      const box = getSelectionBoundingBox(selection, strokes, objects);
      if (!box) return null;
      const hitR = HANDLE_HIT_RADIUS_PX / viewport.zoom;
      const handles: Array<{ id: HandleId; x: number; y: number }> = [
        { id: 'nw', x: box.x, y: box.y },
        { id: 'ne', x: box.x + box.width, y: box.y },
        { id: 'sw', x: box.x, y: box.y + box.height },
        { id: 'se', x: box.x + box.width, y: box.y + box.height },
        { id: 'rotate', x: box.x + box.width / 2, y: box.y - 24 / viewport.zoom },
      ];
      for (const h of handles) {
        if (Math.hypot(worldX - h.x, worldY - h.y) <= hitR) {
          return h.id;
        }
      }
      return null;
    }

    function handleWheel(e: React.WheelEvent<HTMLCanvasElement>) {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.08 : 0.92;
        const nextZoom = Math.min(3, Math.max(0.4, Number((viewport.zoom * factor).toFixed(2))));
        onViewportChange({ ...viewport, zoom: nextZoom });
      }
    }

    function handleDoubleClick(e: React.MouseEvent<HTMLCanvasElement>) {
      if (tool !== 'select') return;
      const [wx, wy] = screenToWorld(e.clientX, e.clientY);
      const hit = findTopElementAtPoint(wx, wy, strokes, objects);
      if (hit?.category === 'object') {
        const obj = objects.find((o) => o.id === hit.id);
        if (obj && (obj.kind === 'text' || obj.kind === 'sticky')) {
          onOpenInlineEdit?.(obj);
        }
      }
    }

    function handlePointerDown(e: ReactPointerEvent<HTMLCanvasElement>) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      activePointersRef.current.set(e.pointerId, {
        clientX: e.clientX,
        clientY: e.clientY,
        pointerType: e.pointerType,
      });

      // Two-finger pinch zoom & pan gesture cleanly cancels any accidental drawing stroke
      if (activePointersRef.current.size === 2) {
        const pts = Array.from(activePointersRef.current.values());
        const dist = Math.max(
          10,
          Math.hypot(pts[1].clientX - pts[0].clientX, pts[1].clientY - pts[0].clientY),
        );
        pinchRef.current = {
          initialDist: dist,
          initialMidX: (pts[0].clientX + pts[1].clientX) / 2,
          initialMidY: (pts[0].clientY + pts[1].clientY) / 2,
          initialZoom: viewport.zoom,
          initialPanX: viewport.panX,
          initialPanY: viewport.panY,
        };
        interactionRef.current = null;
        previewSceneRef.current = null;
        primaryPointerIdRef.current = null;
        scheduleDraw();
        return;
      }

      if (primaryPointerIdRef.current !== null && primaryPointerIdRef.current !== e.pointerId) {
        return;
      }

      if (e.pointerType === 'pen') {
        onPenDetected?.();
      }

      e.preventDefault();
      primaryPointerIdRef.current = e.pointerId;
      safeSetPointerCapture(e.currentTarget, e.pointerId);

      const [wx, wy] = screenToWorld(e.clientX, e.clientY);
      const nativeEv = e.nativeEvent as PointerEvent & {
        tiltX?: number;
        tiltY?: number;
        buttons?: number;
      };
      const isStylusBarrelEraser =
        e.pointerType === 'pen' && ((nativeEv.buttons ?? e.buttons ?? 0) & 32) !== 0;
      updateStylusHoverDom(null);

      // Stylus-Only mode: fingers pan the board (or select/move existing objects if in Select tool)
      if (!shouldAcceptStrokePointer(e.pointerType, penOnly)) {
        if (tool === 'select') {
          const hit = findTopElementAtPoint(wx, wy, strokes, objects);
          if (hit) {
            const already = selection.some((s) => s.category === hit.category && s.id === hit.id);
            if (!already) onSelectionChange([hit]);
            interactionRef.current = {
              kind: 'move',
              lastWorldX: wx,
              lastWorldY: wy,
              baseSnapshot: { strokes, objects },
              moved: false,
            };
            return;
          }
        }
        interactionRef.current = {
          kind: 'pan',
          startScreenX: e.clientX,
          startScreenY: e.clientY,
          initialPanX: viewport.panX,
          initialPanY: viewport.panY,
        };
        return;
      }

      // Laser pointer: transient trail only
      if (!isStylusBarrelEraser && tool === 'laser') {
        laserPointsRef.current.push({ x: wx, y: wy, at: performance.now() });
        interactionRef.current = { kind: 'laser' };
        scheduleDraw();
        return;
      }

      // Sticky Note creation
      if (!isStylusBarrelEraser && tool === 'sticky') {
        const noteObj: WhiteboardStickyObject = {
          id: generateWhiteboardId('sticky'),
          kind: 'sticky',
          x: Math.round(wx - 90),
          y: Math.round(wy - 70),
          width: 180,
          height: 140,
          text: 'New Note',
          noteColor: stickyColor,
          rotation: 0,
          zIndex: 0,
        };
        onCommitObject(noteObj);
        onSelectionChange([{ category: 'object', id: noteObj.id }]);
        onOpenInlineEdit?.(noteObj);
        primaryPointerIdRef.current = null;
        return;
      }

      // Text annotation creation
      if (!isStylusBarrelEraser && tool === 'text') {
        const textObj: WhiteboardTextObject = {
          id: generateWhiteboardId('text'),
          kind: 'text',
          x: Math.round(wx - 80),
          y: Math.round(wy - 22),
          width: 220,
          height: 56,
          text: 'Double-tap to edit',
          color,
          fontSize: 22,
          rotation: 0,
          zIndex: 0,
        };
        onCommitObject(textObj);
        onSelectionChange([{ category: 'object', id: textObj.id }]);
        onOpenInlineEdit?.(textObj);
        primaryPointerIdRef.current = null;
        return;
      }

      // Select tool (handles -> selected box move -> hit element -> lasso/marquee)
      if (!isStylusBarrelEraser && tool === 'select') {
        const handleHit = hitTestHandle(wx, wy);
        const selBox = getSelectionBoundingBox(selection, strokes, objects);
        if (handleHit && selBox) {
          if (handleHit === 'rotate') {
            const centerX = selBox.x + selBox.width / 2;
            const centerY = selBox.y + selBox.height / 2;
            interactionRef.current = {
              kind: 'rotate',
              centerX,
              centerY,
              startAngle: Math.atan2(wy - centerY, wx - centerX),
              baseSnapshot: { strokes, objects },
            };
          } else {
            interactionRef.current = {
              kind: 'resize',
              handle: handleHit,
              initialBounds: selBox,
              baseSnapshot: { strokes, objects },
            };
          }
          return;
        }

        const hit = findTopElementAtPoint(wx, wy, strokes, objects);
        if (hit && selectSubMode !== 'lasso') {
          const isSelected = selection.some((s) => s.category === hit.category && s.id === hit.id);
          if (!isSelected) {
            onSelectionChange(e.shiftKey ? [...selection, hit] : [hit]);
          }
          interactionRef.current = {
            kind: 'move',
            lastWorldX: wx,
            lastWorldY: wy,
            baseSnapshot: { strokes, objects },
            moved: false,
          };
          return;
        }

        // Empty canvas or Lasso sub-mode starts lasso or marquee
        if (selectSubMode === 'lasso') {
          interactionRef.current = { kind: 'lasso', points: [[wx, wy]] };
        } else {
          onSelectionChange([]);
          interactionRef.current = {
            kind: 'marquee',
            startX: wx,
            startY: wy,
            currentX: wx,
            currentY: wy,
          };
        }
        scheduleDraw();
        return;
      }

      // Geometric Shape drag-to-place tool
      if (!isStylusBarrelEraser && tool === 'shape') {
        interactionRef.current = {
          kind: 'shape-draw',
          startX: wx,
          startY: wy,
          currentX: wx,
          currentY: wy,
        };
        scheduleDraw();
        return;
      }

      // Drawing tools: pen / highlighter / eraser (plus stylus barrel eraser button)
      const strokeTool =
        isStylusBarrelEraser || tool === 'eraser'
          ? 'eraser'
          : tool === 'highlighter'
            ? 'highlighter'
            : 'pen';

      if (strokeTool === 'eraser' && tool === 'eraser') {
        const rect = e.currentTarget.getBoundingClientRect();
        updateEraserCursorDom({ x: e.clientX - rect.left, y: e.clientY - rect.top });
      } else {
        updateEraserCursorDom(null);
      }

      const pressure = normalizePointerPressure(e.pressure, e.pointerType);
      const tiltBoost =
        e.pointerType === 'pen' ? computeTiltMultiplier(nativeEv.tiltX, nativeEv.tiltY) : 1;
      const baseSize = getBrushPixelSize(strokeTool, sizePreset) * tiltBoost;

      const pt: StrokePoint = [wx, wy, pressure];
      const stroke: WhiteboardStroke = {
        id: generateWhiteboardId('stroke'),
        tool: strokeTool,
        color,
        size: Number(baseSize.toFixed(2)),
        opacity: strokeTool === 'eraser' ? 1 : opacity,
        isPenInput: e.pointerType === 'pen',
        tilts:
          e.pointerType === 'pen' &&
          typeof nativeEv.tiltX === 'number' &&
          typeof nativeEv.tiltY === 'number'
            ? [[nativeEv.tiltX, nativeEv.tiltY]]
            : undefined,
        points: [pt],
      };
      interactionRef.current = { kind: 'draw', stroke };
      scheduleDraw();
    }

    function handlePointerMove(e: ReactPointerEvent<HTMLCanvasElement>) {
      if (activePointersRef.current.has(e.pointerId)) {
        activePointersRef.current.set(e.pointerId, {
          clientX: e.clientX,
          clientY: e.clientY,
          pointerType: e.pointerType,
        });
      }

      // 2-finger pinch zoom & pan
      if (activePointersRef.current.size === 2 && pinchRef.current) {
        e.preventDefault();
        const pts = Array.from(activePointersRef.current.values());
        const dist = Math.max(
          10,
          Math.hypot(pts[1].clientX - pts[0].clientX, pts[1].clientY - pts[0].clientY),
        );
        const midX = (pts[0].clientX + pts[1].clientX) / 2;
        const midY = (pts[0].clientY + pts[1].clientY) / 2;
        const scaleFactor = dist / pinchRef.current.initialDist;
        const nextZoom = Math.min(
          3,
          Math.max(0.4, Number((pinchRef.current.initialZoom * scaleFactor).toFixed(2))),
        );
        onViewportChange({
          zoom: nextZoom,
          panX: pinchRef.current.initialPanX + (midX - pinchRef.current.initialMidX),
          panY: pinchRef.current.initialPanY + (midY - pinchRef.current.initialMidY),
        });
        return;
      }

      if (tool === 'eraser' && e.pointerType !== 'touch') {
        const rect = e.currentTarget.getBoundingClientRect();
        updateEraserCursorDom({ x: e.clientX - rect.left, y: e.clientY - rect.top });
        updateStylusHoverDom(null);
      } else if (e.pointerType === 'pen' && !interactionRef.current) {
        // Apple Pencil / stylus hover nib preview for non-eraser ink/laser tools (zero React re-render)
        updateEraserCursorDom(null);
        if (tool === 'pen' || tool === 'highlighter' || tool === 'laser') {
          const rect = e.currentTarget.getBoundingClientRect();
          updateStylusHoverDom({ x: e.clientX - rect.left, y: e.clientY - rect.top });
        } else {
          updateStylusHoverDom(null);
        }
      }

      if (primaryPointerIdRef.current !== e.pointerId || !interactionRef.current) return;
      updateStylusHoverDom(null);
      e.preventDefault();

      const interaction = interactionRef.current;

      if (interaction.kind === 'pan') {
        onViewportChange({
          ...viewport,
          panX: interaction.initialPanX + (e.clientX - interaction.startScreenX),
          panY: interaction.initialPanY + (e.clientY - interaction.startScreenY),
        });
        return;
      }

      const [wx, wy] = screenToWorld(e.clientX, e.clientY);

      if (interaction.kind === 'move') {
        const dx = wx - interaction.lastWorldX;
        const dy = wy - interaction.lastWorldY;
        if (Math.hypot(dx, dy) < 0.5) return;
        const base = previewSceneRef.current ?? interaction.baseSnapshot;
        previewSceneRef.current = translateSelection(base.strokes, base.objects, selection, dx, dy);
        interaction.lastWorldX = wx;
        interaction.lastWorldY = wy;
        interaction.moved = true;
        scheduleDraw();
        return;
      }

      if (interaction.kind === 'resize') {
        const b = interaction.initialBounds;
        let nextX = b.x;
        let nextY = b.y;
        let nextW = b.width;
        let nextH = b.height;

        if (interaction.handle === 'se') {
          nextW = Math.max(MIN_OBJECT_SIZE, wx - b.x);
          nextH = Math.max(MIN_OBJECT_SIZE, wy - b.y);
        } else if (interaction.handle === 'nw') {
          nextX = Math.min(b.x + b.width - MIN_OBJECT_SIZE, wx);
          nextY = Math.min(b.y + b.height - MIN_OBJECT_SIZE, wy);
          nextW = b.x + b.width - nextX;
          nextH = b.y + b.height - nextY;
        } else if (interaction.handle === 'ne') {
          nextY = Math.min(b.y + b.height - MIN_OBJECT_SIZE, wy);
          nextW = Math.max(MIN_OBJECT_SIZE, wx - b.x);
          nextH = b.y + b.height - nextY;
        } else if (interaction.handle === 'sw') {
          nextX = Math.min(b.x + b.width - MIN_OBJECT_SIZE, wx);
          nextW = b.x + b.width - nextX;
          nextH = Math.max(MIN_OBJECT_SIZE, wy - b.y);
        }

        previewSceneRef.current = scaleSelectionToBounds(
          interaction.baseSnapshot.strokes,
          interaction.baseSnapshot.objects,
          selection,
          interaction.initialBounds,
          { x: nextX, y: nextY, width: nextW, height: nextH },
        );
        scheduleDraw();
        return;
      }

      if (interaction.kind === 'rotate') {
        const angle = Math.atan2(wy - interaction.centerY, wx - interaction.centerX);
        const delta = angle - interaction.startAngle;
        previewSceneRef.current = rotateSelectionByAngle(
          interaction.baseSnapshot.strokes,
          interaction.baseSnapshot.objects,
          selection,
          delta,
        );
        scheduleDraw();
        return;
      }

      if (interaction.kind === 'marquee') {
        interaction.currentX = wx;
        interaction.currentY = wy;
        scheduleDraw();
        return;
      }

      if (interaction.kind === 'lasso') {
        const last = interaction.points[interaction.points.length - 1];
        if (!last || Math.hypot(wx - last[0], wy - last[1]) >= 4) {
          interaction.points.push([wx, wy]);
          scheduleDraw();
        }
        return;
      }

      if (interaction.kind === 'shape-draw') {
        interaction.currentX = wx;
        interaction.currentY = wy;
        scheduleDraw();
        return;
      }

      // Process high-frequency coalesced events for Apple Pencil / stylus smoothness
      const samples = getCoalescedPointerSamples(e.nativeEvent);

      if (interaction.kind === 'laser') {
        const now = performance.now();
        for (const s of samples) {
          const [lx, ly] = screenToWorld(s.clientX, s.clientY);
          laserPointsRef.current.push({ x: lx, y: ly, at: now });
        }
        scheduleDraw();
        return;
      }

      if (interaction.kind === 'draw') {
        const stroke = interaction.stroke;
        for (const s of samples) {
          const [sx, sy] = screenToWorld(s.clientX, s.clientY);
          const pt: StrokePoint = [sx, sy, normalizePointerPressure(s.pressure, e.pointerType)];
          const last = stroke.points[stroke.points.length - 1];
          if (simplifyPointDistance(last, pt)) {
            stroke.points.push(pt);
          }
        }
        scheduleDraw();
      }
    }

    function finishPointer(e: ReactPointerEvent<HTMLCanvasElement>) {
      activePointersRef.current.delete(e.pointerId);
      if (activePointersRef.current.size < 2) {
        pinchRef.current = null;
      }

      if (primaryPointerIdRef.current !== e.pointerId) return;
      primaryPointerIdRef.current = null;
      safeReleasePointerCapture(e.currentTarget, e.pointerId);
      if (tool !== 'eraser') {
        updateEraserCursorDom(null);
      }

      const interaction = interactionRef.current;
      interactionRef.current = null;

      if (!interaction) return;

      if (
        (interaction.kind === 'move' ||
          interaction.kind === 'resize' ||
          interaction.kind === 'rotate') &&
        previewSceneRef.current
      ) {
        const nextSnap = previewSceneRef.current;
        previewSceneRef.current = null;
        onCommitSceneTransform(nextSnap);
        scheduleDraw();
        return;
      }
      previewSceneRef.current = null;

      if (interaction.kind === 'marquee') {
        const rx = Math.min(interaction.startX, interaction.currentX);
        const ry = Math.min(interaction.startY, interaction.currentY);
        const rw = Math.abs(interaction.currentX - interaction.startX);
        const rh = Math.abs(interaction.currentY - interaction.startY);
        if (rw >= 6 && rh >= 6) {
          const hits = findElementsInMarquee(
            { x: rx, y: ry, width: rw, height: rh },
            strokes,
            objects,
          );
          onSelectionChange(hits);
          if (hits.length > 0) onStatusAnnounce?.(`Selected ${hits.length} item(s).`);
        }
        scheduleDraw();
        return;
      }

      if (interaction.kind === 'lasso') {
        if (interaction.points.length >= 3) {
          const hits = findElementsInLasso(interaction.points, strokes, objects);
          onSelectionChange(hits);
          if (hits.length > 0) onStatusAnnounce?.(`Lasso selected ${hits.length} item(s).`);
        }
        scheduleDraw();
        return;
      }

      if (interaction.kind === 'shape-draw') {
        let w = Math.abs(interaction.currentX - interaction.startX);
        let h = Math.abs(interaction.currentY - interaction.startY);
        let x = Math.min(interaction.startX, interaction.currentX);
        let y = Math.min(interaction.startY, interaction.currentY);
        if (w < 12 && h < 12) {
          // Single tap stamps a clean default-sized shape
          w = 120;
          h = shapeKind === 'line' || shapeKind === 'arrow' ? 36 : 96;
          x = interaction.startX - w / 2;
          y = interaction.startY - h / 2;
        }
        if (shapeKind === 'square' || shapeKind === 'circle') {
          const side = Math.max(w, h);
          w = side;
          h = side;
        }
        const shapeObj: WhiteboardShapeObject = {
          id: generateWhiteboardId('shape'),
          kind: 'shape',
          shapeKind,
          x,
          y,
          width: w,
          height: h,
          strokeColor: color,
          strokeWidth: getBrushPixelSize('shape', sizePreset),
          opacity,
          rotation: 0,
          zIndex: 0,
        };
        onCommitObject(shapeObj);
        scheduleDraw();
        return;
      }

      if (interaction.kind === 'draw' && interaction.stroke.points.length > 0) {
        onCommitStroke(interaction.stroke);
      }
      scheduleDraw();
    }

    const isEmptyBoard = strokes.length === 0 && objects.length === 0;

    return (
      <div
        ref={containerRef}
        className={`ms-wb-stage ${tool === 'eraser' ? 'ms-wb-stage--eraser' : ''} ${
          tool === 'select' ? 'ms-wb-stage--select' : ''
        }`}
        data-no-ptr="true"
      >
        <canvas
          ref={canvasRef}
          className="ms-wb-canvas"
          aria-label="Interactive classroom whiteboard canvas"
          onWheel={handleWheel}
          onDoubleClick={handleDoubleClick}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishPointer}
          onPointerCancel={finishPointer}
          onLostPointerCapture={finishPointer}
          onPointerLeave={() => {
            updateEraserCursorDom(null);
            updateStylusHoverDom(null);
          }}
        />

        {isEmptyBoard && (
          <div className="ms-wb-empty-hint" aria-hidden="true">
            Draw with mouse, touch, or Apple Pencil
          </div>
        )}

        <div
          ref={stylusHoverElRef}
          className="ms-wb-stylus-hover-dot"
          aria-hidden="true"
          style={{
            display: 'none',
            width: `${hoverDiameter}px`,
            height: `${hoverDiameter}px`,
            borderColor: tool === 'laser' ? laserColor : color,
          }}
        />

        <div
          ref={eraserCursorElRef}
          className="ms-wb-eraser-ring"
          aria-hidden="true"
          style={{
            display: 'none',
            width: `${eraserDiameter}px`,
            height: `${eraserDiameter}px`,
          }}
        />
      </div>
    );
  },
);
