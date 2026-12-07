import { useEffect, useRef, useState, type PointerEvent } from 'react';

interface ProfilePhotoCropModalProps {
  imageSrc: string;
  isSaving: boolean;
  onCancel: () => void;
  onSave: (croppedDataUrl: string) => void;
}

const PREVIEW_SIZE = 240;
const OUTPUT_SIZE = 256;

export function ProfilePhotoCropModal({
  imageSrc,
  isSaving,
  onCancel,
  onSave,
}: ProfilePhotoCropModalProps) {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragStartRef = useRef<{ x: number; y: number; origX: number; origY: number } | null>(null);

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && !isSaving) {
        onCancel();
      }
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isSaving, onCancel]);

  function clampOffset(nextX: number, nextY: number, currentZoom: number) {
    if (!naturalSize.w || !naturalSize.h) return { x: 0, y: 0 };
    const baseScale = Math.max(PREVIEW_SIZE / naturalSize.w, PREVIEW_SIZE / naturalSize.h);
    const drawW = naturalSize.w * baseScale * currentZoom;
    const drawH = naturalSize.h * baseScale * currentZoom;
    const maxX = Math.max(0, (drawW - PREVIEW_SIZE) / 2);
    const maxY = Math.max(0, (drawH - PREVIEW_SIZE) / 2);
    return {
      x: Math.min(maxX, Math.max(-maxX, nextX)),
      y: Math.min(maxY, Math.max(-maxY, nextY)),
    };
  }

  function handlePointerDown(e: PointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      origX: offset.x,
      origY: offset.y,
    };
  }

  function handlePointerMove(e: PointerEvent<HTMLDivElement>) {
    if (!dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setOffset(clampOffset(dragStartRef.current.origX + dx, dragStartRef.current.origY + dy, zoom));
  }

  function handlePointerUp() {
    dragStartRef.current = null;
  }

  function handleZoomChange(nextZoom: number) {
    setZoom(nextZoom);
    setOffset((prev) => clampOffset(prev.x, prev.y, nextZoom));
  }

  function handleConfirmCrop() {
    const img = imgRef.current;
    if (!img || !naturalSize.w || !naturalSize.h) return;

    const canvas = document.createElement('canvas');
    canvas.width = OUTPUT_SIZE;
    canvas.height = OUTPUT_SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const baseScale = Math.max(PREVIEW_SIZE / naturalSize.w, PREVIEW_SIZE / naturalSize.h);
    const drawW = naturalSize.w * baseScale * zoom;
    const drawH = naturalSize.h * baseScale * zoom;
    const ratio = OUTPUT_SIZE / PREVIEW_SIZE;

    const drawX = ((PREVIEW_SIZE - drawW) / 2 + offset.x) * ratio;
    const drawY = ((PREVIEW_SIZE - drawH) / 2 + offset.y) * ratio;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
    ctx.drawImage(img, drawX, drawY, drawW * ratio, drawH * ratio);

    const croppedDataUrl = canvas.toDataURL('image/jpeg', 0.88);
    onSave(croppedDataUrl);
  }

  const baseScale =
    naturalSize.w && naturalSize.h
      ? Math.max(PREVIEW_SIZE / naturalSize.w, PREVIEW_SIZE / naturalSize.h)
      : 1;
  const imgWidth = naturalSize.w * baseScale * zoom;
  const imgHeight = naturalSize.h * baseScale * zoom;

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
          <p className="ms-crop-hint">Drag to reposition and use the slider to zoom.</p>
        </div>

        <div
          className="ms-crop-stage"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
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
          <div className="ms-crop-frame" aria-hidden="true" />
        </div>

        <div className="ms-crop-controls">
          <label htmlFor="ms-crop-zoom" className="ms-profile-label" style={{ marginBottom: 0 }}>
            Zoom ({zoom.toFixed(1)}×)
          </label>
          <input
            id="ms-crop-zoom"
            type="range"
            min="1"
            max="3"
            step="0.05"
            value={zoom}
            onChange={(e) => handleZoomChange(Number(e.target.value))}
            disabled={isSaving}
            className="ms-crop-slider"
          />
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
