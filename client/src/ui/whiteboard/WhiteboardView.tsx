import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Circle,
  Copy,
  Download,
  Eraser,
  Hand,
  Highlighter,
  ImagePlus,
  Lasso,
  Layers,
  Maximize2,
  Minimize2,
  MousePointer,
  Palette,
  PenTool,
  Plus,
  Pointer,
  Redo2,
  Shapes,
  Sparkles,
  StickyNote,
  Trash2,
  Type,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { SensoryVisualTheme } from '@shared/models/index.js';
import { useToast } from '@ui/motion/index.js';
import {
  WhiteboardCanvas,
  type WhiteboardCanvasHandle,
  type WhiteboardViewport,
} from './WhiteboardCanvas.js';
import type { RecognizedShapeResult } from './shapeRecognition.js';
import {
  clearBoard,
  createHistoryState,
  deleteSelectionFromScene,
  duplicateSelectionInScene,
  formatWhiteboardFilename,
  generateWhiteboardId,
  getNextZIndex,
  loadRecentInkColors,
  loadSavedPenPresets,
  loadWhiteboardDraft,
  pushBoardObject,
  pushStroke,
  recordRecentInkColor,
  redoStroke,
  savePenPresetsList,
  saveWhiteboardDraft,
  shiftSelectionLayer,
  undoStroke,
  updateBoardSceneWithHistory,
  WHITEBOARD_THEME_STORAGE_KEY,
} from './whiteboardEngine.js';
import {
  BRUSH_SIZE_CONFIG,
  CALM_INK_SWATCHES,
  HIGHLIGHTER_SWATCHES,
  LASER_SWATCHES,
  SHAPE_TOOL_OPTIONS,
  STICKY_NOTE_COLORS,
  TEMPLATE_OPTIONS,
  WHITEBOARD_THEME_OPTIONS,
  type BrushSizePreset,
  type PenPreset,
  type SelectSubMode,
  type SelectionRef,
  type StickyNoteColorId,
  type WhiteboardBoardObject,
  type WhiteboardHistoryState,
  type WhiteboardImageObject,
  type WhiteboardSceneSnapshot,
  type WhiteboardShapeKind,
  type WhiteboardShapeObject,
  type WhiteboardStickyObject,
  type WhiteboardStroke,
  type WhiteboardTemplate,
  type WhiteboardTextObject,
  type WhiteboardTool,
} from './whiteboardTypes.js';
import './Whiteboard.css';

interface WhiteboardViewProps {
  /** 'page' renders inside the EducatorShell workspace; 'drawer' renders as a calm modal overlay inside LearningPlayer */
  mode?: 'page' | 'drawer';
  contextLabel?: string;
  /** Authenticated account ID that owns persisted drafts (enforces account isolation across logins/tabs) */
  ownerAccountId?: string;
  /** Distinct draft slot key (e.g. 'educator' vs 'learner:<studentId>:<activityId>') so educator & learner drafts never mix */
  draftScopeKey?: string;
  /** Automatically locks board theme to the active learner profile when opened inside LearningPlayer */
  learnerTheme?: SensoryVisualTheme;
  onCloseDrawer?: () => void;
}

const IPAD_TIP_DISMISSED_KEY = 'ms_wb_ipad_tip_dismissed';

export function WhiteboardView({
  mode = 'page',
  contextLabel,
  ownerAccountId = 'default',
  draftScopeKey = 'educator',
  learnerTheme,
  onCloseDrawer,
}: WhiteboardViewProps) {
  const initialDraft = loadWhiteboardDraft(ownerAccountId, draftScopeKey);
  const [history, setHistory] = useState<WhiteboardHistoryState>(() =>
    createHistoryState(initialDraft?.strokes ?? [], initialDraft?.objects ?? []),
  );
  const [tool, setTool] = useState<WhiteboardTool>('pen');
  const [selectSubMode, setSelectSubMode] = useState<SelectSubMode>('pointer');
  const [shapeKind, setShapeKind] = useState<WhiteboardShapeKind>('rectangle');
  const [stickyColor, setStickyColor] = useState<StickyNoteColorId>('sky');
  const [penColor, setPenColor] = useState<string>(CALM_INK_SWATCHES[2].hex);
  const [highlighterColor, setHighlighterColor] = useState<string>(HIGHLIGHTER_SWATCHES[0].hex);
  const [laserColor, setLaserColor] = useState<string>(LASER_SWATCHES[0].hex);
  const [penOpacity, setPenOpacity] = useState<number>(1);
  const [highlighterOpacity, setHighlighterOpacity] = useState<number>(0.34);
  const [recentColors, setRecentColors] = useState<string[]>(() => loadRecentInkColors());
  const [penPresets, setPenPresets] = useState<PenPreset[]>(() => loadSavedPenPresets());
  const [sizePreset, setSizePreset] = useState<BrushSizePreset>('medium');
  const [template, setTemplate] = useState<WhiteboardTemplate>(initialDraft?.template ?? 'blank');
  const [boardTheme, setBoardTheme] = useState<SensoryVisualTheme>(() => {
    try {
      const saved = globalThis.localStorage?.getItem(WHITEBOARD_THEME_STORAGE_KEY);
      if (WHITEBOARD_THEME_OPTIONS.some((opt) => opt.id === saved)) {
        return saved as SensoryVisualTheme;
      }
    } catch {
      // Ignore
    }
    return 'soft_cream';
  });
  const [penOnly, setPenOnly] = useState<boolean>(false);
  const [inkToShape, setInkToShape] = useState<boolean>(false);
  const [autoPalmEngaged, setAutoPalmEngaged] = useState<boolean>(false);
  const [focusFullscreen, setFocusFullscreen] = useState<boolean>(false);
  const [viewport, setViewport] = useState<WhiteboardViewport>({ zoom: 1, panX: 0, panY: 0 });
  const [selection, setSelection] = useState<SelectionRef[]>([]);
  const [activePopover, setActivePopover] = useState<'background' | 'theme' | null>(null);
  const [editingObjectId, setEditingObjectId] = useState<string | null>(null);
  const [editingTextValue, setEditingTextValue] = useState<string>('');
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [ipadTipDismissed, setIpadTipDismissed] = useState<boolean>(() => {
    try {
      return globalThis.localStorage?.getItem(IPAD_TIP_DISMISSED_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const canvasHandleRef = useRef<WhiteboardCanvasHandle | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const clearVersionRef = useRef<number>(0);
  const activeScopeRef = useRef<string>(`${ownerAccountId}:${draftScopeKey}`);
  const { pushToast, pushUndoToast } = useToast();

  const activeTheme: SensoryVisualTheme = learnerTheme ?? boardTheme;
  const activeColor = tool === 'highlighter' ? highlighterColor : penColor;
  const activeOpacity = tool === 'highlighter' ? highlighterOpacity : penOpacity;

  const announce = useCallback((msg: string) => {
    setStatusMessage(msg);
  }, []);

  const handleSelectColor = useCallback(
    (hex: string) => {
      if (tool === 'highlighter') {
        setHighlighterColor(hex);
      } else {
        setPenColor(hex);
      }
      setRecentColors(recordRecentInkColor(hex));
    },
    [tool],
  );

  const handleSaveTheme = useCallback(
    (nextTheme: SensoryVisualTheme) => {
      setBoardTheme(nextTheme);
      setActivePopover(null);
      try {
        globalThis.localStorage?.setItem(WHITEBOARD_THEME_STORAGE_KEY, nextTheme);
      } catch {
        // Ignore
      }
      const match = WHITEBOARD_THEME_OPTIONS.find((t) => t.id === nextTheme);
      announce(`${match?.label ?? nextTheme} theme applied to whiteboard.`);
    },
    [announce],
  );

  // Reload isolated draft whenever ownerAccountId or draftScopeKey changes
  useEffect(() => {
    const nextComposite = `${ownerAccountId}:${draftScopeKey}`;
    if (activeScopeRef.current === nextComposite) return;
    activeScopeRef.current = nextComposite;
    clearVersionRef.current += 1;
    const loaded = loadWhiteboardDraft(ownerAccountId, draftScopeKey);
    setHistory(createHistoryState(loaded?.strokes ?? [], loaded?.objects ?? []));
    setTemplate(loaded?.template ?? 'blank');
    setSelection([]);
    setEditingObjectId(null);
  }, [ownerAccountId, draftScopeKey]);

  // Auto-save local draft in sessionStorage scoped to ownerAccountId + draftScopeKey
  useEffect(() => {
    saveWhiteboardDraft(history.strokes, template, ownerAccountId, draftScopeKey, history.objects);
  }, [history.strokes, history.objects, template, ownerAccountId, draftScopeKey]);

  const handleCommitStroke = useCallback((stroke: WhiteboardStroke) => {
    clearVersionRef.current += 1;
    setHistory((prev) => pushStroke(prev, stroke));
  }, []);

  const handleConvertStrokeToShape = useCallback(
    (originalStroke: WhiteboardStroke, recognized: RecognizedShapeResult) => {
      clearVersionRef.current += 1;
      setHistory((prev) => {
        const nextShape: WhiteboardShapeObject = {
          id: generateWhiteboardId('shape'),
          kind: 'shape',
          shapeKind: recognized.shapeKind,
          x: recognized.x,
          y: recognized.y,
          width: recognized.width,
          height: recognized.height,
          strokeColor: originalStroke.color,
          strokeWidth: Math.max(2, Math.min(8, originalStroke.size * 0.65)),
          opacity: originalStroke.opacity ?? 1,
          rotation: recognized.rotation,
          zIndex: getNextZIndex(prev),
        };
        return pushBoardObject(prev, nextShape);
      });
      announce(`Converted sketch to ${recognized.shapeKind}. Press Undo to revert.`);
    },
    [announce],
  );

  const handleCommitObject = useCallback((obj: WhiteboardBoardObject) => {
    clearVersionRef.current += 1;
    setHistory((prev) => pushBoardObject(prev, obj));
  }, []);

  const handleCommitSceneTransform = useCallback((snapshot: WhiteboardSceneSnapshot) => {
    clearVersionRef.current += 1;
    setHistory((prev) => updateBoardSceneWithHistory(prev, snapshot.strokes, snapshot.objects));
  }, []);

  const handleOpenInlineEdit = useCallback((obj: WhiteboardTextObject | WhiteboardStickyObject) => {
    setEditingObjectId(obj.id);
    setEditingTextValue(obj.text);
  }, []);

  const handleSaveInlineEdit = useCallback(() => {
    if (!editingObjectId) return;
    const trimmed = editingTextValue.trim() || 'Note';
    setHistory((prev) =>
      updateBoardSceneWithHistory(
        prev,
        prev.strokes,
        prev.objects.map((o) =>
          o.id === editingObjectId && (o.kind === 'text' || o.kind === 'sticky')
            ? { ...o, text: trimmed }
            : o,
        ),
      ),
    );
    setEditingObjectId(null);
    setEditingTextValue('');
  }, [editingObjectId, editingTextValue]);

  const handlePenDetected = useCallback(() => {
    setAutoPalmEngaged((alreadySaw) => {
      if (!alreadySaw) {
        setPenOnly(true);
        announce('Apple Pencil or stylus detected. Stylus-only drawing enabled.');
      }
      return true;
    });
  }, [announce]);

  const handleUndo = useCallback(() => {
    clearVersionRef.current += 1;
    setHistory((prev) => {
      if (prev.strokes.length === 0 && prev.objects.length === 0) return prev;
      announce('Undid last change.');
      return undoStroke(prev);
    });
  }, [announce]);

  const handleRedo = useCallback(() => {
    clearVersionRef.current += 1;
    setHistory((prev) => {
      if (prev.redoStack.length === 0) return prev;
      announce('Redid change.');
      return redoStroke(prev);
    });
  }, [announce]);

  const handleDeleteSelected = useCallback(() => {
    if (selection.length === 0) return;
    clearVersionRef.current += 1;
    setHistory((prev) => {
      const next = deleteSelectionFromScene(prev.strokes, prev.objects, selection);
      return updateBoardSceneWithHistory(prev, next.strokes, next.objects);
    });
    announce(`Deleted ${selection.length} selected item(s).`);
    setSelection([]);
  }, [selection, announce]);

  const handleDuplicateSelected = useCallback(() => {
    if (selection.length === 0) return;
    clearVersionRef.current += 1;
    let duplicatedSelection: SelectionRef[] = [];
    setHistory((prev) => {
      const res = duplicateSelectionInScene(prev.strokes, prev.objects, selection);
      duplicatedSelection = res.newSelection;
      return updateBoardSceneWithHistory(prev, res.snapshot.strokes, res.snapshot.objects);
    });
    if (duplicatedSelection.length > 0) {
      setSelection(duplicatedSelection);
    }
    announce('Duplicated selected item(s).');
  }, [selection, announce]);

  const handleLayerShift = useCallback(
    (direction: 'forward' | 'backward') => {
      if (selection.length === 0) return;
      clearVersionRef.current += 1;
      setHistory((prev) => {
        const next = shiftSelectionLayer(prev.strokes, prev.objects, selection, direction);
        return updateBoardSceneWithHistory(prev, next.strokes, next.objects);
      });
      announce(direction === 'forward' ? 'Brought forward.' : 'Sent backward.');
    },
    [selection, announce],
  );

  const handleApplyColorToSelected = useCallback(
    (hex: string) => {
      if (selection.length === 0) return;
      const strokeIds = new Set(selection.filter((s) => s.category === 'stroke').map((s) => s.id));
      const objectIds = new Set(selection.filter((s) => s.category === 'object').map((s) => s.id));
      clearVersionRef.current += 1;
      setHistory((prev) =>
        updateBoardSceneWithHistory(
          prev,
          prev.strokes.map((s) => (strokeIds.has(s.id) ? { ...s, color: hex } : s)),
          prev.objects.map((o) => {
            if (!objectIds.has(o.id)) return o;
            if (o.kind === 'shape') return { ...o, strokeColor: hex };
            if (o.kind === 'text') return { ...o, color: hex };
            return o;
          }),
        ),
      );
      setRecentColors(recordRecentInkColor(hex));
    },
    [selection],
  );

  const handleSaveCurrentPreset = useCallback(() => {
    const presetTool = tool === 'highlighter' ? 'highlighter' : 'pen';
    const nextPreset: PenPreset = {
      id: generateWhiteboardId('preset'),
      label: `${BRUSH_SIZE_CONFIG[sizePreset].label} ${presetTool === 'highlighter' ? 'Mark' : 'Ink'}`,
      tool: presetTool,
      color: activeColor,
      sizePreset,
      opacity: activeOpacity,
    };
    const nextList = [nextPreset, ...penPresets].slice(0, 6);
    setPenPresets(nextList);
    savePenPresetsList(nextList);
    announce(`Saved ${nextPreset.label} preset.`);
  }, [tool, sizePreset, activeColor, activeOpacity, penPresets, announce]);

  const handleClearBoard = useCallback(() => {
    if (history.strokes.length === 0 && history.objects.length === 0) return;
    const clearedSnapshot = { strokes: history.strokes, objects: history.objects };
    const thisClearToken = ++clearVersionRef.current;
    const targetScope = activeScopeRef.current;
    setHistory((prev) => clearBoard(prev));
    setSelection([]);
    announce('Whiteboard cleared. Use Undo to restore.');
    pushUndoToast({
      title: 'Whiteboard cleared',
      description: 'Tap Undo within 5 seconds to restore all items.',
      tone: 'info',
      durationMs: 5000,
      onCommit: () => {},
      onUndo: () => {
        if (clearVersionRef.current !== thisClearToken || activeScopeRef.current !== targetScope) {
          return;
        }
        clearVersionRef.current += 1;
        setHistory({
          strokes: clearedSnapshot.strokes,
          objects: clearedSnapshot.objects,
          redoStack: [],
          clearedSnapshot: null,
        });
        announce('Whiteboard restored.');
      },
    });
  }, [history.strokes, history.objects, announce, pushUndoToast]);

  const handleExportPng = useCallback(() => {
    const dataUrl = canvasHandleRef.current?.exportPngDataUrl();
    if (!dataUrl) {
      pushToast({
        title: 'Unable to export whiteboard image',
        tone: 'error',
      });
      return;
    }
    const filename = formatWhiteboardFilename();
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    announce(`Exported ${filename}.`);
    pushToast({
      title: 'Saved PNG image',
      description: filename,
      tone: 'success',
    });
  }, [announce, pushToast]);

  const handleImageUploadChange = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        if (!result) return;
        const img = new Image();
        img.onload = () => {
          const maxDim = 320;
          const scale = Math.min(1, maxDim / Math.max(img.width || maxDim, img.height || maxDim));
          const w = Math.max(80, Math.round((img.width || 240) * scale));
          const h = Math.max(80, Math.round((img.height || 180) * scale));
          const imgObj: WhiteboardImageObject = {
            id: generateWhiteboardId('img'),
            kind: 'image',
            x: Math.round((220 - viewport.panX) / viewport.zoom),
            y: Math.round((120 - viewport.panY) / viewport.zoom),
            width: w,
            height: h,
            dataUrl: result,
            alt: file.name,
            rotation: 0,
            zIndex: 0,
          };
          handleCommitObject(imgObj);
          setTool('select');
          setSelection([{ category: 'object', id: imgObj.id }]);
          announce(`Added image ${file.name}.`);
        };
        img.src = result;
      };
      reader.readAsDataURL(file);
    },
    [viewport.panX, viewport.panY, viewport.zoom, handleCommitObject, announce],
  );

  // Keyboard shortcuts
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable;
      if (isEditable) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd' && selection.length > 0) {
        e.preventDefault();
        handleDuplicateSelected();
        return;
      }

      if ((e.key === 'Delete' || e.key === 'Backspace') && selection.length > 0) {
        e.preventDefault();
        handleDeleteSelected();
        return;
      }

      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const lower = e.key.toLowerCase();
      if (lower === 'v') {
        e.preventDefault();
        setTool('select');
        announce('Select tool selected.');
      } else if (lower === 'p') {
        e.preventDefault();
        setTool('pen');
        announce('Pen tool selected.');
      } else if (lower === 'h') {
        e.preventDefault();
        setTool('highlighter');
        announce('Highlighter tool selected.');
      } else if (lower === 'e') {
        e.preventDefault();
        setTool('eraser');
        announce('Eraser tool selected.');
      } else if (lower === 'l') {
        e.preventDefault();
        setTool('laser');
        announce('Laser pointer selected.');
      } else if (lower === 's') {
        e.preventDefault();
        setTool('shape');
        announce('Shape tool selected.');
      } else if (lower === 't') {
        e.preventDefault();
        setTool('text');
        announce('Text tool selected.');
      } else if (lower === 'n') {
        e.preventDefault();
        setTool('sticky');
        announce('Sticky note tool selected.');
      } else if (e.key === 'Escape') {
        if (editingObjectId) {
          setEditingObjectId(null);
        } else if (activePopover) {
          setActivePopover(null);
        } else if (selection.length > 0) {
          setSelection([]);
        } else if (focusFullscreen) {
          e.preventDefault();
          setFocusFullscreen(false);
        } else if (mode === 'drawer' && onCloseDrawer) {
          e.preventDefault();
          onCloseDrawer();
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    handleUndo,
    handleRedo,
    handleDuplicateSelected,
    handleDeleteSelected,
    selection.length,
    editingObjectId,
    activePopover,
    focusFullscreen,
    mode,
    onCloseDrawer,
    announce,
  ]);

  function dismissIpadTip() {
    setIpadTipDismissed(true);
    try {
      globalThis.localStorage?.setItem(IPAD_TIP_DISMISSED_KEY, 'true');
    } catch {
      // Ignore
    }
  }

  const editingObject = useMemo(() => {
    if (!editingObjectId) return null;
    return history.objects.find(
      (o): o is WhiteboardTextObject | WhiteboardStickyObject =>
        o.id === editingObjectId && (o.kind === 'text' || o.kind === 'sticky'),
    );
  }, [editingObjectId, history.objects]);

  const canUndo = history.strokes.length > 0 || history.objects.length > 0;
  const canRedo = history.redoStack.length > 0;
  const activeTemplateMeta = TEMPLATE_OPTIONS.find((t) => t.id === template) ?? TEMPLATE_OPTIONS[0];
  const activeThemeMeta =
    WHITEBOARD_THEME_OPTIONS.find((t) => t.id === activeTheme) ?? WHITEBOARD_THEME_OPTIONS[0];

  const paletteList = tool === 'highlighter' ? HIGHLIGHTER_SWATCHES : CALM_INK_SWATCHES;

  return (
    <section
      className={`ms-sensory-root ms-wb-shell ${mode === 'drawer' ? 'ms-wb-shell--drawer' : ''} ${
        focusFullscreen ? 'ms-wb-shell--fullscreen' : ''
      }`}
      data-sensory-theme={activeTheme}
      aria-label="Classroom Whiteboard"
      data-testid="whiteboard-view"
    >
      <div className="pr-sr-only" role="status" aria-live="polite">
        {statusMessage}
      </div>

      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        className="pr-sr-only"
        aria-label="Upload image to whiteboard"
        onChange={handleImageUploadChange}
      />

      {/* Top Header Bar: Title + Zoom + Undo/Redo + Clear + Export */}
      <header className="ms-wb-header">
        <div className="ms-wb-title-block">
          <h1 className="ms-wb-title">Classroom Whiteboard</h1>
          {contextLabel && <span className="ms-wb-context-pill">{contextLabel}</span>}
        </div>

        <div className="ms-wb-header-actions">
          <button
            type="button"
            className={`ms-wb-toggle-pill ${penOnly ? 'ms-wb-toggle-pill--active' : ''}`}
            aria-pressed={penOnly}
            onClick={() => {
              setPenOnly((prev) => {
                const next = !prev;
                announce(
                  next
                    ? 'Pen-Only stylus mode enabled. Fingers pan and zoom the canvas.'
                    : 'Touch and Pen drawing enabled.',
                );
                return next;
              });
            }}
            title={
              penOnly
                ? 'Pen-Only: Apple Pencil draws while fingers pan and zoom'
                : 'Touch + Pen: draw with finger, stylus, or mouse'
            }
          >
            <Hand size={16} strokeWidth={2} aria-hidden="true" />
            <span>{penOnly ? 'Pen-Only' : 'Touch + Pen'}</span>
          </button>

          <div className="ms-wb-zoom-pill" role="group" aria-label="Canvas zoom controls">
            <button
              type="button"
              className="ms-wb-zoom-btn"
              aria-label="Zoom out"
              onClick={() =>
                setViewport((v) => ({
                  ...v,
                  zoom: Math.max(0.4, Number((v.zoom - 0.15).toFixed(2))),
                }))
              }
            >
              <ZoomOut size={16} strokeWidth={2.2} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="ms-wb-zoom-reset ms-tabular"
              aria-label="Reset zoom and position"
              title="Reset zoom to 100%"
              onClick={() => setViewport({ zoom: 1, panX: 0, panY: 0 })}
            >
              {Math.round(viewport.zoom * 100)}%
            </button>
            <button
              type="button"
              className="ms-wb-zoom-btn"
              aria-label="Zoom in"
              onClick={() =>
                setViewport((v) => ({
                  ...v,
                  zoom: Math.min(3, Number((v.zoom + 0.15).toFixed(2))),
                }))
              }
            >
              <ZoomIn size={16} strokeWidth={2.2} aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            className="ms-wb-icon-btn"
            onClick={handleUndo}
            disabled={!canUndo}
            aria-label="Undo last stroke"
            title="Undo (Ctrl+Z)"
          >
            <Undo2 size={19} strokeWidth={2} aria-hidden="true" />
          </button>

          <button
            type="button"
            className="ms-wb-icon-btn"
            onClick={handleRedo}
            disabled={!canRedo}
            aria-label="Redo stroke"
            title="Redo (Ctrl+Shift+Z)"
          >
            <Redo2 size={19} strokeWidth={2} aria-hidden="true" />
          </button>

          <button
            type="button"
            className="ms-wb-action-btn"
            onClick={handleClearBoard}
            disabled={!canUndo}
            aria-label="Clear whiteboard"
          >
            <Trash2 size={17} strokeWidth={2} aria-hidden="true" />
            <span>Clear</span>
          </button>

          <button
            type="button"
            className="ms-wb-action-btn ms-wb-action-btn--primary"
            onClick={handleExportPng}
            aria-label="Export whiteboard as PNG"
          >
            <Download size={17} strokeWidth={2} aria-hidden="true" />
            <span>Export PNG</span>
          </button>

          {mode === 'page' && (
            <button
              type="button"
              className="ms-wb-icon-btn"
              aria-label={focusFullscreen ? 'Exit fullscreen board' : 'Enter fullscreen board'}
              aria-pressed={focusFullscreen}
              title={focusFullscreen ? 'Exit fullscreen (Esc)' : 'Board focus mode'}
              onClick={() => setFocusFullscreen((prev) => !prev)}
            >
              {focusFullscreen ? (
                <Minimize2 size={19} strokeWidth={2} aria-hidden="true" />
              ) : (
                <Maximize2 size={19} strokeWidth={2} aria-hidden="true" />
              )}
            </button>
          )}

          {mode === 'drawer' && onCloseDrawer && (
            <button
              type="button"
              className="ms-wb-action-btn"
              onClick={onCloseDrawer}
              aria-label="Close whiteboard"
            >
              <X size={18} strokeWidth={2.2} aria-hidden="true" />
              <span>Done</span>
            </button>
          )}
        </div>
      </header>

      {/* Primary Grouped Toolbar: Drawing | Creation | Canvas */}
      <div className="ms-wb-toolbar-stack">
        <div className="ms-wb-toolbar" role="toolbar" aria-label="Whiteboard primary tools">
          {/* Group 1: Drawing */}
          <div className="ms-wb-group" role="group" aria-label="Drawing tools">
            <button
              type="button"
              className={`ms-wb-tool-btn ${tool === 'select' ? 'ms-wb-tool-btn--active' : ''}`}
              aria-pressed={tool === 'select'}
              aria-label="Select tool (V)"
              title="Select & Move (V)"
              onClick={() => {
                setTool('select');
                setActivePopover(null);
              }}
            >
              <MousePointer size={18} strokeWidth={2} aria-hidden="true" />
              <span>Select</span>
            </button>

            <button
              type="button"
              className={`ms-wb-tool-btn ${tool === 'pen' ? 'ms-wb-tool-btn--active' : ''}`}
              aria-pressed={tool === 'pen'}
              aria-label="Pen tool (P)"
              title="Pen (P)"
              onClick={() => {
                setTool('pen');
                setActivePopover(null);
              }}
            >
              <PenTool size={18} strokeWidth={2} aria-hidden="true" />
              <span>Pen</span>
            </button>

            <button
              type="button"
              className={`ms-wb-tool-btn ${tool === 'highlighter' ? 'ms-wb-tool-btn--active' : ''}`}
              aria-pressed={tool === 'highlighter'}
              aria-label="Highlighter tool (H)"
              title="Highlighter (H)"
              onClick={() => {
                setTool('highlighter');
                setActivePopover(null);
              }}
            >
              <Highlighter size={18} strokeWidth={2} aria-hidden="true" />
              <span>Highlight</span>
            </button>

            <button
              type="button"
              className={`ms-wb-tool-btn ${tool === 'eraser' ? 'ms-wb-tool-btn--active' : ''}`}
              aria-pressed={tool === 'eraser'}
              aria-label="Eraser tool (E)"
              title="Eraser (E)"
              onClick={() => {
                setTool('eraser');
                setActivePopover(null);
              }}
            >
              <Eraser size={18} strokeWidth={2} aria-hidden="true" />
              <span>Eraser</span>
            </button>

            <button
              type="button"
              className={`ms-wb-tool-btn ${tool === 'laser' ? 'ms-wb-tool-btn--active' : ''}`}
              aria-pressed={tool === 'laser'}
              aria-label="Laser pointer (L)"
              title="Laser pointer (L)"
              onClick={() => {
                setTool('laser');
                setActivePopover(null);
              }}
            >
              <Pointer size={18} strokeWidth={2} aria-hidden="true" />
              <span>Laser</span>
            </button>
          </div>

          <div className="ms-wb-divider" aria-hidden="true" />

          {/* Group 2: Creation */}
          <div className="ms-wb-group" role="group" aria-label="Creation tools">
            <button
              type="button"
              className={`ms-wb-tool-btn ${tool === 'shape' ? 'ms-wb-tool-btn--active' : ''}`}
              aria-pressed={tool === 'shape'}
              aria-label="Shapes tool (S)"
              title="Shapes (S)"
              onClick={() => {
                setTool('shape');
                setActivePopover(null);
              }}
            >
              <Shapes size={18} strokeWidth={2} aria-hidden="true" />
              <span>Shapes</span>
            </button>

            <button
              type="button"
              className={`ms-wb-tool-btn ${tool === 'text' ? 'ms-wb-tool-btn--active' : ''}`}
              aria-pressed={tool === 'text'}
              aria-label="Text tool (T)"
              title="Add text (T)"
              onClick={() => {
                setTool('text');
                setActivePopover(null);
              }}
            >
              <Type size={18} strokeWidth={2} aria-hidden="true" />
              <span>Text</span>
            </button>

            <button
              type="button"
              className={`ms-wb-tool-btn ${tool === 'sticky' ? 'ms-wb-tool-btn--active' : ''}`}
              aria-pressed={tool === 'sticky'}
              aria-label="Sticky notes tool (N)"
              title="Add sticky note (N)"
              onClick={() => {
                setTool('sticky');
                setActivePopover(null);
              }}
            >
              <StickyNote size={18} strokeWidth={2} aria-hidden="true" />
              <span>Sticky</span>
            </button>

            <button
              type="button"
              className="ms-wb-tool-btn"
              aria-label="Insert image"
              title="Insert image onto canvas"
              onClick={() => imageInputRef.current?.click()}
            >
              <ImagePlus size={18} strokeWidth={2} aria-hidden="true" />
              <span>Image</span>
            </button>
          </div>

          <div className="ms-wb-divider" aria-hidden="true" />

          {/* Group 3: Canvas Settings */}
          <div className="ms-wb-group" role="group" aria-label="Canvas settings">
            <button
              type="button"
              className={`ms-wb-tool-btn ${inkToShape ? 'ms-wb-tool-btn--purple' : ''}`}
              aria-pressed={inkToShape}
              onClick={() => {
                setInkToShape((prev) => {
                  const next = !prev;
                  announce(
                    next
                      ? 'Ink to Shape enabled. Hand-drawn geometry snaps cleanly.'
                      : 'Ink to Shape disabled.',
                  );
                  return next;
                });
              }}
              title="Automatically convert sketched circles, triangles, rectangles, arrows, and polygons into editable shapes"
            >
              <Sparkles size={17} strokeWidth={2} aria-hidden="true" />
              <span>Ink to Shape</span>
            </button>

            <button
              type="button"
              className={`ms-wb-tool-btn ${
                activePopover === 'background' ? 'ms-wb-tool-btn--active' : ''
              }`}
              aria-expanded={activePopover === 'background'}
              onClick={() =>
                setActivePopover((prev) => (prev === 'background' ? null : 'background'))
              }
            >
              <Layers size={17} strokeWidth={2} aria-hidden="true" />
              <span>Background: {activeTemplateMeta.label}</span>
            </button>

            {mode === 'page' && !learnerTheme && (
              <button
                type="button"
                className={`ms-wb-tool-btn ${
                  activePopover === 'theme' ? 'ms-wb-tool-btn--active' : ''
                }`}
                aria-expanded={activePopover === 'theme'}
                onClick={() => setActivePopover((prev) => (prev === 'theme' ? null : 'theme'))}
              >
                <Palette size={17} strokeWidth={2} aria-hidden="true" />
                <span>Theme: {activeThemeMeta.label}</span>
              </button>
            )}
          </div>
        </div>

        {/* Contextual Background Template Picker */}
        {activePopover === 'background' && (
          <div className="ms-wb-context-bar" role="group" aria-label="Background template options">
            {TEMPLATE_OPTIONS.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                className={`ms-wb-tpl-btn ${template === tpl.id ? 'ms-wb-tpl-btn--active' : ''}`}
                aria-pressed={template === tpl.id}
                title={tpl.description}
                onClick={() => {
                  setTemplate(tpl.id);
                  setActivePopover(null);
                  announce(`${tpl.label} background selected.`);
                }}
              >
                {tpl.label}
              </button>
            ))}
          </div>
        )}

        {/* Contextual 6 Visual Theme Picker (standalone classroom whiteboard only) */}
        {activePopover === 'theme' && mode === 'page' && !learnerTheme && (
          <div
            className="ms-wb-context-bar"
            role="group"
            aria-label="Whiteboard visual theme options"
          >
            {WHITEBOARD_THEME_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`ms-wb-tpl-btn ${activeTheme === opt.id ? 'ms-wb-tpl-btn--active' : ''}`}
                aria-pressed={activeTheme === opt.id}
                onClick={() => handleSaveTheme(opt.id)}
              >
                <span
                  className="ms-wb-theme-dot"
                  style={{ backgroundColor: opt.canvasBg, borderColor: opt.inkDefault }}
                  aria-hidden="true"
                />
                <span>{opt.label}</span>
              </button>
            ))}
          </div>
        )}

        {/* Contextual Sub-Toolbar Driven by Active Tool */}
        {activePopover === null && (
          <div className="ms-wb-context-bar" aria-label="Active tool options">
            {(tool === 'pen' || tool === 'highlighter') && (
              <>
                <div className="ms-wb-group ms-wb-swatches" role="group" aria-label="Ink colour">
                  {paletteList.map((swatch) => {
                    const isSelected = activeColor.toLowerCase() === swatch.hex.toLowerCase();
                    return (
                      <button
                        key={swatch.id}
                        type="button"
                        className={`ms-wb-swatch ${isSelected ? 'ms-wb-swatch--active' : ''}`}
                        aria-label={swatch.label}
                        aria-pressed={isSelected}
                        title={swatch.label}
                        onClick={() => handleSelectColor(swatch.hex)}
                      >
                        <span
                          className="ms-wb-swatch-dot"
                          style={{
                            backgroundColor: swatch.hex,
                            border:
                              swatch.hex.toUpperCase() === '#FFFFFF'
                                ? '1.5px solid #CBD5E1'
                                : undefined,
                          }}
                          aria-hidden="true"
                        />
                      </button>
                    );
                  })}

                  <label className="ms-wb-color-picker-btn" title="Choose custom ink colour">
                    <span className="pr-sr-only">Custom ink colour</span>
                    <Palette size={16} strokeWidth={2} aria-hidden="true" />
                    <input
                      type="color"
                      aria-label="Custom ink colour"
                      value={activeColor}
                      onChange={(e) => handleSelectColor(e.target.value)}
                    />
                  </label>
                </div>

                {recentColors.length > 0 && (
                  <div className="ms-wb-group" role="group" aria-label="Recent colours">
                    <span className="ms-wb-sublabel">Recent</span>
                    {recentColors.slice(0, 4).map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        className={`ms-wb-mini-swatch ${
                          activeColor.toLowerCase() === hex.toLowerCase()
                            ? 'ms-wb-mini-swatch--active'
                            : ''
                        }`}
                        aria-label={`Recent colour ${hex}`}
                        onClick={() => handleSelectColor(hex)}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                )}

                <div className="ms-wb-group" role="group" aria-label="Brush size">
                  {(['fine', 'medium', 'thick'] as const).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      className={`ms-wb-size-btn ${sizePreset === preset ? 'ms-wb-size-btn--active' : ''}`}
                      aria-pressed={sizePreset === preset}
                      aria-label={`${BRUSH_SIZE_CONFIG[preset].label} stroke width`}
                      onClick={() => setSizePreset(preset)}
                    >
                      <span
                        className={`ms-wb-size-dot ms-wb-size-dot--${preset}`}
                        aria-hidden="true"
                      />
                      <span>{BRUSH_SIZE_CONFIG[preset].label}</span>
                    </button>
                  ))}
                </div>

                <label className="ms-wb-opacity-control">
                  <span className="ms-wb-sublabel ms-tabular">
                    Opacity {Math.round(activeOpacity * 100)}%
                  </span>
                  <input
                    type="range"
                    min={15}
                    max={100}
                    step={5}
                    aria-label="Ink opacity"
                    value={Math.round(activeOpacity * 100)}
                    onChange={(e) => {
                      const nextOp = Number(e.target.value) / 100;
                      if (tool === 'highlighter') setHighlighterOpacity(nextOp);
                      else setPenOpacity(nextOp);
                    }}
                  />
                </label>

                <div className="ms-wb-group" role="group" aria-label="Saved pen presets">
                  {penPresets.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      className="ms-wb-preset-chip"
                      onClick={() => {
                        setTool(preset.tool);
                        setSizePreset(preset.sizePreset);
                        if (preset.tool === 'highlighter') {
                          setHighlighterColor(preset.color);
                          setHighlighterOpacity(preset.opacity);
                        } else {
                          setPenColor(preset.color);
                          setPenOpacity(preset.opacity);
                        }
                        announce(`Loaded ${preset.label} preset.`);
                      }}
                    >
                      <span
                        className="ms-wb-preset-dot"
                        style={{ backgroundColor: preset.color }}
                        aria-hidden="true"
                      />
                      <span>{preset.label}</span>
                    </button>
                  ))}
                  <button
                    type="button"
                    className="ms-wb-preset-chip"
                    onClick={handleSaveCurrentPreset}
                    aria-label="Save current pen preset"
                  >
                    <Plus size={14} strokeWidth={2.4} aria-hidden="true" />
                    <span>Save Preset</span>
                  </button>
                </div>
              </>
            )}

            {tool === 'eraser' && (
              <div className="ms-wb-group" role="group" aria-label="Eraser size">
                <span className="ms-wb-sublabel">Eraser width</span>
                {(['fine', 'medium', 'thick'] as const).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className={`ms-wb-size-btn ${sizePreset === preset ? 'ms-wb-size-btn--active' : ''}`}
                    aria-pressed={sizePreset === preset}
                    onClick={() => setSizePreset(preset)}
                  >
                    <span>{BRUSH_SIZE_CONFIG[preset].label}</span>
                  </button>
                ))}
              </div>
            )}

            {tool === 'laser' && (
              <div className="ms-wb-group" role="group" aria-label="Laser colour">
                <span className="ms-wb-sublabel">Laser trail</span>
                {LASER_SWATCHES.map((swatch) => (
                  <button
                    key={swatch.id}
                    type="button"
                    className={`ms-wb-swatch ${laserColor === swatch.hex ? 'ms-wb-swatch--active' : ''}`}
                    aria-label={`Laser ${swatch.label}`}
                    aria-pressed={laserColor === swatch.hex}
                    onClick={() => setLaserColor(swatch.hex)}
                  >
                    <span
                      className="ms-wb-swatch-dot"
                      style={{ backgroundColor: swatch.hex }}
                      aria-hidden="true"
                    />
                  </button>
                ))}
                <span className="ms-wb-context-hint">
                  Fades automatically after release and is excluded from saved boards
                </span>
              </div>
            )}

            {tool === 'select' && (
              <>
                <div className="ms-wb-group" role="group" aria-label="Selection mode">
                  <button
                    type="button"
                    className={`ms-wb-size-btn ${selectSubMode === 'pointer' ? 'ms-wb-size-btn--active' : ''}`}
                    aria-pressed={selectSubMode === 'pointer'}
                    onClick={() => setSelectSubMode('pointer')}
                  >
                    <MousePointer size={15} strokeWidth={2} aria-hidden="true" />
                    <span>Tap &amp; Box</span>
                  </button>
                  <button
                    type="button"
                    className={`ms-wb-size-btn ${selectSubMode === 'lasso' ? 'ms-wb-size-btn--active' : ''}`}
                    aria-pressed={selectSubMode === 'lasso'}
                    onClick={() => setSelectSubMode('lasso')}
                  >
                    <Lasso size={15} strokeWidth={2} aria-hidden="true" />
                    <span>Lasso</span>
                  </button>
                </div>

                {selection.length > 0 ? (
                  <div className="ms-wb-group" role="group" aria-label="Selected item actions">
                    <span className="ms-wb-selection-pill ms-tabular">
                      {selection.length} selected
                    </span>
                    <button
                      type="button"
                      className="ms-wb-size-btn"
                      onClick={handleDuplicateSelected}
                      aria-label="Duplicate selected"
                    >
                      <Copy size={15} strokeWidth={2} aria-hidden="true" />
                      <span>Duplicate</span>
                    </button>
                    <button
                      type="button"
                      className="ms-wb-size-btn"
                      onClick={() => handleLayerShift('forward')}
                      aria-label="Bring forward"
                    >
                      <ArrowUp size={15} strokeWidth={2} aria-hidden="true" />
                      <span>Front</span>
                    </button>
                    <button
                      type="button"
                      className="ms-wb-size-btn"
                      onClick={() => handleLayerShift('backward')}
                      aria-label="Send backward"
                    >
                      <ArrowDown size={15} strokeWidth={2} aria-hidden="true" />
                      <span>Back</span>
                    </button>
                    {CALM_INK_SWATCHES.slice(0, 6).map((swatch) => (
                      <button
                        key={swatch.id}
                        type="button"
                        className="ms-wb-mini-swatch"
                        aria-label={`Recolor selection ${swatch.label}`}
                        style={{ backgroundColor: swatch.hex }}
                        onClick={() => handleApplyColorToSelected(swatch.hex)}
                      />
                    ))}
                    <button
                      type="button"
                      className="ms-wb-size-btn ms-wb-size-btn--danger"
                      onClick={handleDeleteSelected}
                      aria-label="Delete selected"
                    >
                      <Trash2 size={15} strokeWidth={2} aria-hidden="true" />
                      <span>Delete</span>
                    </button>
                  </div>
                ) : (
                  <span className="ms-wb-context-hint">
                    Tap to select, drag corners to resize, or circle multiple items with Lasso
                  </span>
                )}
              </>
            )}

            {tool === 'shape' && (
              <>
                <div className="ms-wb-group" role="group" aria-label="Shape options">
                  {SHAPE_TOOL_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`ms-wb-size-btn ${shapeKind === opt.id ? 'ms-wb-size-btn--active' : ''}`}
                      aria-pressed={shapeKind === opt.id}
                      onClick={() => setShapeKind(opt.id)}
                    >
                      {opt.id === 'circle' && (
                        <Circle size={14} strokeWidth={2} aria-hidden="true" />
                      )}
                      <span>{opt.label}</span>
                    </button>
                  ))}
                </div>
                <div className="ms-wb-group ms-wb-swatches" role="group" aria-label="Shape colour">
                  {CALM_INK_SWATCHES.slice(0, 7).map((swatch) => (
                    <button
                      key={swatch.id}
                      type="button"
                      className={`ms-wb-swatch ${
                        penColor.toLowerCase() === swatch.hex.toLowerCase()
                          ? 'ms-wb-swatch--active'
                          : ''
                      }`}
                      aria-label={`Shape ${swatch.label}`}
                      onClick={() => handleSelectColor(swatch.hex)}
                    >
                      <span
                        className="ms-wb-swatch-dot"
                        style={{ backgroundColor: swatch.hex }}
                        aria-hidden="true"
                      />
                    </button>
                  ))}
                </div>
              </>
            )}

            {tool === 'text' && (
              <>
                <div className="ms-wb-group ms-wb-swatches" role="group" aria-label="Text colour">
                  {CALM_INK_SWATCHES.slice(0, 7).map((swatch) => (
                    <button
                      key={swatch.id}
                      type="button"
                      className={`ms-wb-swatch ${
                        penColor.toLowerCase() === swatch.hex.toLowerCase()
                          ? 'ms-wb-swatch--active'
                          : ''
                      }`}
                      aria-label={`Text ${swatch.label}`}
                      onClick={() => handleSelectColor(swatch.hex)}
                    >
                      <span
                        className="ms-wb-swatch-dot"
                        style={{ backgroundColor: swatch.hex }}
                        aria-hidden="true"
                      />
                    </button>
                  ))}
                </div>
                <span className="ms-wb-context-hint">
                  Tap canvas to place text, or double-tap any text box in Select mode to edit
                </span>
              </>
            )}

            {tool === 'sticky' && (
              <>
                <div className="ms-wb-group" role="group" aria-label="Sticky note colour">
                  {(Object.keys(STICKY_NOTE_COLORS) as StickyNoteColorId[]).map((colorId) => {
                    const meta = STICKY_NOTE_COLORS[colorId];
                    const active = stickyColor === colorId;
                    return (
                      <button
                        key={colorId}
                        type="button"
                        className={`ms-wb-size-btn ${active ? 'ms-wb-size-btn--active' : ''}`}
                        aria-pressed={active}
                        onClick={() => setStickyColor(colorId)}
                      >
                        <span
                          className="ms-wb-preset-dot"
                          style={{ backgroundColor: meta.bg, borderColor: meta.border }}
                          aria-hidden="true"
                        />
                        <span>{meta.label}</span>
                      </button>
                    );
                  })}
                </div>
                <span className="ms-wb-context-hint">Tap canvas to drop a sticky note</span>
              </>
            )}
          </div>
        )}
      </div>

      <div className="ms-wb-stage-shell">
        <WhiteboardCanvas
          ref={canvasHandleRef}
          strokes={history.strokes}
          objects={history.objects}
          tool={tool}
          selectSubMode={selectSubMode}
          shapeKind={shapeKind}
          stickyColor={stickyColor}
          color={activeColor}
          laserColor={laserColor}
          opacity={activeOpacity}
          sizePreset={sizePreset}
          template={template}
          theme={activeTheme}
          penOnly={penOnly}
          inkToShape={inkToShape}
          viewport={viewport}
          selection={selection}
          onViewportChange={setViewport}
          onSelectionChange={setSelection}
          onPenDetected={handlePenDetected}
          onCommitStroke={handleCommitStroke}
          onConvertStrokeToShape={handleConvertStrokeToShape}
          onCommitObject={handleCommitObject}
          onCommitSceneTransform={handleCommitSceneTransform}
          onOpenInlineEdit={handleOpenInlineEdit}
          onStatusAnnounce={announce}
        />

        {editingObject && (
          <div
            className="ms-wb-inline-editor"
            role="dialog"
            aria-label={editingObject.kind === 'sticky' ? 'Edit sticky note' : 'Edit text box'}
          >
            <textarea
              rows={3}
              value={editingTextValue}
              onChange={(e) => setEditingTextValue(e.target.value)}
              aria-label="Object text content"
              autoFocus
            />
            <div className="ms-wb-inline-editor-actions">
              <button
                type="button"
                className="ms-wb-action-btn"
                onClick={() => setEditingObjectId(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="ms-wb-action-btn ms-wb-action-btn--primary"
                onClick={handleSaveInlineEdit}
              >
                Save Text
              </button>
            </div>
          </div>
        )}
      </div>

      {!ipadTipDismissed && (
        <div className="ms-wb-tip-bar" role="note">
          <span>
            {autoPalmEngaged ? 'Apple Pencil detected and palm rejection is active. ' : ''}
            On iPadOS, turn off <strong>Settings → Apple Pencil → Scribble</strong> for smooth
            uninterrupted writing, or enable Pen-Only to pan with one finger.
          </span>
          <button
            type="button"
            className="ms-wb-tip-dismiss"
            aria-label="Dismiss iPad tip"
            onClick={dismissIpadTip}
          >
            <X size={15} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>
      )}
    </section>
  );
}
