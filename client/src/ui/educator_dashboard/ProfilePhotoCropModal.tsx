import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent,
  type WheelEvent,
} from 'react';
import { Minus, Plus, RotateCcw } from 'lucide-react';

interface ProfilePhotoCropModalProps {
  imageSrc: string;
  isSaving: boolean;
  onCancel: () => void;
  onSave: (croppedDataUrl: string) => void;
}

const MAX_PREVIEW_SIZE = 240;
const MIN_PREVIEW_SIZE = 180;
const OUTPUT_SIZE = 256;
const MIN_ZOOM = 1;
const MAX_ZOOM = 3;
const ZOOM_STEP = 0.2;

function clampZoom(value: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number(value.toFixed(2))));
}

function getResponsiveStageSize(): number {
  if (typeof window === 'undefined' || !window.innerWidth) {
    return MAX_PREVIEW_SIZE;
  }
  return Math.min(MAX_PREVIEW_SIZE, Math.max(MIN_PREVIEW_SIZE, window.innerWidth - 88));
}

function getPointerDistance(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function getPointerMidpoint(
  a: { x: number; y: number },
  b: { x: number; y: number },
): { x: number; y: number } {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function computeClampedOffset(
  nextX: number,
  nextY: number,
  currentZoom: number,
  currentStageSize: number,
  naturalSize: { w: number; h: number },
): { x: number; y: number } {
  if (!naturalSize.w || !naturalSize.h) return { x: 0, y: 0 };
  const baseScale = Math.max(currentStageSize / naturalSize.w, currentStageSize / naturalSize.h);
  const drawW = naturalSize.w * baseScale * currentZoom;
  const drawH = naturalSize.h * baseScale * currentZoom;
  const maxX = Math.max(0, (drawW - currentStageSize) / 2);
  const maxY = Math.max(0, (drawH - currentStageSize) / 2);
  return {
    x: Math.min(maxX, Math.max(-maxX, nextX)),
    y: Math.min(maxY, Math.max(-maxY, nextY)),
  };
}

export function ProfilePhotoCropModal({
  imageSrc,
  isSaving,
  onCancel,
  onSave,
}: ProfilePhotoCropModalProps) {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [stageSize, setStageSize] = useState<number>(getResponsiveStageSize);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const zoomRef = useRef(1);
  const offsetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const dragStartRef = useRef<{ x: number; y: number; origX: number; origY: number } | null>(null);
  const pinchStartRef = useRef<{
    dist: number;
    zoom: number;
    midX: number;
    midY: number;
    origX: number;
    origY: number;
  } | null>(null);

  useEffect(() => {
    function handleResize() {
      const nextSize = getResponsiveStageSize();
      setStageSize(nextSize);
    }
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && !isSaving) {
        onCancel();
      }
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isSaving, onCancel]);

  function clampOffset(
    nextX: number,
    nextY: number,
    currentZoom: number,
    currentStageSize = stageSize,
  ) {
    return computeClampedOffset(nextX, nextY, currentZoom, currentStageSize, naturalSize);
  }

  function applyZoomAndOffset(nextZoomValue: number, nextOffset: { x: number; y: number }) {
    const clampedZoom = clampZoom(nextZoomValue);
    const clampedOffset = computeClampedOffset(
      nextOffset.x,
      nextOffset.y,
      clampedZoom,
      stageSize,
      naturalSize,
    );
    zoomRef.current = clampedZoom;
    offsetRef.current = clampedOffset;
    setZoom(clampedZoom);
    setOffset(clampedOffset);
  }

  useEffect(() => {
    const clamped = computeClampedOffset(
      offsetRef.current.x,
      offsetRef.current.y,
      zoomRef.current,
      stageSize,
      naturalSize,
    );
    offsetRef.current = clamped;
    setOffset(clamped);
  }, [stageSize, naturalSize]);

  function handlePointerDown(e: PointerEvent<HTMLDivElement>) {
    if (isSaving || !Number.isFinite(e.clientX) || !Number.isFinite(e.clientY)) return;
    if (e.pointerType === 'touch') {
      e.preventDefault();
    }
    const pointerId = Number.isFinite(e.pointerId) ? e.pointerId : 0;
    try {
      e.currentTarget.setPointerCapture?.(pointerId);
    } catch {
      // Ignore synthetic pointer events where capture is unavailable
    }

    activePointersRef.current.set(pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 1) {
      pinchStartRef.current = null;
      dragStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        origX: offsetRef.current.x,
        origY: offsetRef.current.y,
      };
    } else if (activePointersRef.current.size >= 2) {
      const [p1, p2] = Array.from(activePointersRef.current.values());
      const dist = Math.max(1, getPointerDistance(p1, p2));
      const mid = getPointerMidpoint(p1, p2);
      dragStartRef.current = null;
      pinchStartRef.current = {
        dist,
        zoom: zoomRef.current,
        midX: mid.x,
        midY: mid.y,
        origX: offsetRef.current.x,
        origY: offsetRef.current.y,
      };
    }
  }

  function handlePointerMove(e: PointerEvent<HTMLDivElement>) {
    const pointerId = Number.isFinite(e.pointerId) ? e.pointerId : 0;
    if (
      !activePointersRef.current.has(pointerId) ||
      !Number.isFinite(e.clientX) ||
      !Number.isFinite(e.clientY)
    ) {
      return;
    }
    activePointersRef.current.set(pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size >= 2 && pinchStartRef.current) {
      const [p1, p2] = Array.from(activePointersRef.current.values());
      const dist = Math.max(1, getPointerDistance(p1, p2));
      const mid = getPointerMidpoint(p1, p2);
      const nextZoom = clampZoom(
        pinchStartRef.current.zoom * (dist / Math.max(1, pinchStartRef.current.dist)),
      );
      const scaleRatio = nextZoom / Math.max(MIN_ZOOM, pinchStartRef.current.zoom);
      const nextX = pinchStartRef.current.origX * scaleRatio + (mid.x - pinchStartRef.current.midX);
      const nextY = pinchStartRef.current.origY * scaleRatio + (mid.y - pinchStartRef.current.midY);
      applyZoomAndOffset(nextZoom, { x: nextX, y: nextY });
      return;
    }

    if (activePointersRef.current.size === 1 && dragStartRef.current) {
      const dx = e.clientX - dragStartRef.current.x;
      const dy = e.clientY - dragStartRef.current.y;
      const next = clampOffset(
        dragStartRef.current.origX + dx,
        dragStartRef.current.origY + dy,
        zoomRef.current,
      );
      offsetRef.current = next;
      setOffset(next);
    }
  }

  function handlePointerUp(e: PointerEvent<HTMLDivElement>) {
    const pointerId = Number.isFinite(e.pointerId) ? e.pointerId : 0;
    activePointersRef.current.delete(pointerId);
    try {
      if (e.currentTarget.hasPointerCapture?.(pointerId)) {
        e.currentTarget.releasePointerCapture(pointerId);
      }
    } catch {
      // Ignore synthetic pointer events where capture release throws
    }

    pinchStartRef.current = null;
    if (activePointersRef.current.size === 1) {
      const [remaining] = Array.from(activePointersRef.current.values());
      dragStartRef.current = {
        x: remaining.x,
        y: remaining.y,
        origX: offsetRef.current.x,
        origY: offsetRef.current.y,
      };
    } else {
      dragStartRef.current = null;
    }
  }

  function handleWheel(e: WheelEvent<HTMLDivElement>) {
    if (isSaving || !naturalSize.w) return;
    e.preventDefault();
    const step = e.deltaY < 0 ? 0.1 : -0.1;
    applyZoomAndOffset(zoomRef.current + step, offsetRef.current);
  }

  function handleStageKeyDown(e: ReactKeyboardEvent<HTMLDivElement>) {
    if (isSaving || !naturalSize.w) return;
    const nudge = 8;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      applyZoomAndOffset(zoomRef.current, {
        x: offsetRef.current.x - nudge,
        y: offsetRef.current.y,
      });
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      applyZoomAndOffset(zoomRef.current, {
        x: offsetRef.current.x + nudge,
        y: offsetRef.current.y,
      });
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      applyZoomAndOffset(zoomRef.current, {
        x: offsetRef.current.x,
        y: offsetRef.current.y - nudge,
      });
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      applyZoomAndOffset(zoomRef.current, {
        x: offsetRef.current.x,
        y: offsetRef.current.y + nudge,
      });
    }
  }

  function handleZoomChange(nextZoom: number) {
    const scaleRatio = clampZoom(nextZoom) / Math.max(MIN_ZOOM, zoomRef.current);
    applyZoomAndOffset(nextZoom, {
      x: offsetRef.current.x * scaleRatio,
      y: offsetRef.current.y * scaleRatio,
    });
  }

  function handleReset() {
    applyZoomAndOffset(1, { x: 0, y: 0 });
  }

  function handleConfirmCrop() {
    const img = imgRef.current;
    if (!img || !naturalSize.w || !naturalSize.h) return;

    const canvas = document.createElement('canvas');
    canvas.width = OUTPUT_SIZE;
    canvas.height = OUTPUT_SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const baseScale = Math.max(stageSize / naturalSize.w, stageSize / naturalSize.h);
    const drawW = naturalSize.w * baseScale * zoomRef.current;
    const drawH = naturalSize.h * baseScale * zoomRef.current;
    const ratio = OUTPUT_SIZE / stageSize;

    const drawX = ((stageSize - drawW) / 2 + offsetRef.current.x) * ratio;
    const drawY = ((stageSize - drawH) / 2 + offsetRef.current.y) * ratio;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
    ctx.drawImage(img, drawX, drawY, drawW * ratio, drawH * ratio);

    const croppedDataUrl = canvas.toDataURL('image/jpeg', 0.88);
    onSave(croppedDataUrl);
  }

  const baseScale =
    naturalSize.w && naturalSize.h
      ? Math.max(stageSize / naturalSize.w, stageSize / naturalSize.h)
      : 1;
  const imgWidth = naturalSize.w * baseScale * zoom;
  const imgHeight = naturalSize.h * baseScale * zoom;
  const isDefaultView = zoom === 1 && Math.abs(offset.x) < 1 && Math.abs(offset.y) < 1;

  return (
    <div
      className="ms-crop-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ms-crop-title"
    >
      <div className="ms-crop-dialog">
        <div className="ms-crop-header">
          <h3 id="ms-crop-title" className="ms-card-title" style={{ margin: 0 }}>
            Crop profile picture
          </h3>
          <p className="ms-crop-hint">Drag to move and pinch or slide to zoom.</p>
        </div>

        <div
          className="ms-crop-stage"
          style={{ width: `${stageSize}px`, height: `${stageSize}px` }}
          tabIndex={0}
          role="application"
          aria-label="Photo crop area. Drag with one finger, pinch with two fingers to zoom, or use arrow keys to adjust position."
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onWheel={handleWheel}
          onKeyDown={handleStageKeyDown}
        >
          <img
            ref={imgRef}
            src={imageSrc}
            alt="Profile crop preview"
            draggable={false}
            className="ms-crop-image"
            style={
              naturalSize.w
                ? {
                    width: `${imgWidth}px`,
                    height: `${imgHeight}px`,
                    transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`,
                  }
                : undefined
            }
            onLoad={(e) => {
              const target = e.currentTarget;
              setNaturalSize({ w: target.naturalWidth, h: target.naturalHeight });
            }}
          />
          <div className="ms-crop-frame" aria-hidden="true">
            <div className="ms-crop-circle-guide" />
          </div>
        </div>

        <div className="ms-crop-controls">
          <div className="ms-crop-controls-header">
            <label htmlFor="ms-crop-zoom" className="ms-profile-label" style={{ marginBottom: 0 }}>
              Zoom ({zoom.toFixed(1)}×)
            </label>
            <button
              type="button"
              className="ms-crop-reset-btn"
              onClick={handleReset}
              disabled={isSaving || isDefaultView}
            >
              <RotateCcw size={14} aria-hidden="true" />
              Reset
            </button>
          </div>
          <div className="ms-crop-zoom-row">
            <button
              type="button"
              className="ms-crop-zoom-btn"
              onClick={() => handleZoomChange(zoom - ZOOM_STEP)}
              disabled={isSaving || zoom <= MIN_ZOOM}
              aria-label="Zoom out"
            >
              <Minus size={18} aria-hidden="true" />
            </button>
            <input
              id="ms-crop-zoom"
              type="range"
              min={MIN_ZOOM}
              max={MAX_ZOOM}
              step="0.05"
              value={zoom}
              onChange={(e) => handleZoomChange(Number(e.target.value))}
              disabled={isSaving}
              className="ms-crop-slider"
            />
            <button
              type="button"
              className="ms-crop-zoom-btn"
              onClick={() => handleZoomChange(zoom + ZOOM_STEP)}
              disabled={isSaving || zoom >= MAX_ZOOM}
              aria-label="Zoom in"
            >
              <Plus size={18} aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="ms-crop-actions">
          <button type="button" className="btn btn-cancel" onClick={onCancel} disabled={isSaving}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleConfirmCrop}
            disabled={isSaving || !naturalSize.w}
          >
            {isSaving ? 'Saving…' : 'Save photo'}
          </button>
        </div>
      </div>
    </div>
  );
}
