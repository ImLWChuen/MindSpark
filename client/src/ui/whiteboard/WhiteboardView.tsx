import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Download,
  Eraser,
  Hand,
  Highlighter,
  Maximize2,
  Minimize2,
  PenTool,
  Pointer,
  Redo2,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { useToast } from '@ui/motion/index.js';
import { WhiteboardCanvas, type WhiteboardCanvasHandle } from './WhiteboardCanvas.js';
import {
  clearBoard,
  createHistoryState,
  formatWhiteboardFilename,
  loadWhiteboardDraft,
  pushStroke,
  redoStroke,
  saveWhiteboardDraft,
  undoStroke,
} from './whiteboardEngine.js';
import {
  BRUSH_SIZE_CONFIG,
  CALM_INK_SWATCHES,
  TEMPLATE_OPTIONS,
  type BrushSizePreset,
  type WhiteboardHistoryState,
  type WhiteboardStroke,
  type WhiteboardTemplate,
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
  onCloseDrawer?: () => void;
}

const IPAD_TIP_DISMISSED_KEY = 'ms_wb_ipad_tip_dismissed';

export function WhiteboardView({
  mode = 'page',
  contextLabel,
  ownerAccountId = 'default',
  draftScopeKey = 'educator',
  onCloseDrawer,
}: WhiteboardViewProps) {
  const initialDraft = loadWhiteboardDraft(ownerAccountId, draftScopeKey);
  const [history, setHistory] = useState<WhiteboardHistoryState>(() =>
    createHistoryState(initialDraft?.strokes ?? []),
  );
  const [tool, setTool] = useState<WhiteboardTool>('pen');
  const [color, setColor] = useState<string>(CALM_INK_SWATCHES[0].hex);
  const [sizePreset, setSizePreset] = useState<BrushSizePreset>('medium');
  const [template, setTemplate] = useState<WhiteboardTemplate>(initialDraft?.template ?? 'blank');
  const [penOnly, setPenOnly] = useState<boolean>(false);
  const [autoPalmEngaged, setAutoPalmEngaged] = useState<boolean>(false);
  const [focusFullscreen, setFocusFullscreen] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [ipadTipDismissed, setIpadTipDismissed] = useState<boolean>(() => {
    try {
      return globalThis.localStorage?.getItem(IPAD_TIP_DISMISSED_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const canvasHandleRef = useRef<WhiteboardCanvasHandle | null>(null);
  const clearVersionRef = useRef<number>(0);
  const activeScopeRef = useRef<string>(`${ownerAccountId}:${draftScopeKey}`);
  const { pushToast, pushUndoToast } = useToast();

  const announce = useCallback((msg: string) => {
    setStatusMessage(msg);
  }, []);

  // Reload isolated draft whenever ownerAccountId or draftScopeKey changes
  useEffect(() => {
    const nextComposite = `${ownerAccountId}:${draftScopeKey}`;
    if (activeScopeRef.current === nextComposite) return;
    activeScopeRef.current = nextComposite;
    clearVersionRef.current += 1;
    const loaded = loadWhiteboardDraft(ownerAccountId, draftScopeKey);
    setHistory(createHistoryState(loaded?.strokes ?? []));
    setTemplate(loaded?.template ?? 'blank');
  }, [ownerAccountId, draftScopeKey]);

  // Auto-save local draft in sessionStorage scoped to ownerAccountId + draftScopeKey
  useEffect(() => {
    saveWhiteboardDraft(history.strokes, template, ownerAccountId, draftScopeKey);
  }, [history.strokes, template, ownerAccountId, draftScopeKey]);

  const handleCommitStroke = useCallback((stroke: WhiteboardStroke) => {
    clearVersionRef.current += 1;
    setHistory((prev) => pushStroke(prev, stroke));
  }, []);

  const handlePenDetected = useCallback(() => {
    setAutoPalmEngaged((alreadySaw) => {
      if (!alreadySaw) {
        setPenOnly(true);
        announce('Apple Pencil or stylus detected. Palm rejection enabled.');
      }
      return true;
    });
  }, [announce]);

  const handleUndo = useCallback(() => {
    clearVersionRef.current += 1;
    setHistory((prev) => {
      if (prev.strokes.length === 0) return prev;
      announce('Undid last stroke.');
      return undoStroke(prev);
    });
  }, [announce]);

  const handleRedo = useCallback(() => {
    clearVersionRef.current += 1;
    setHistory((prev) => {
      if (prev.redoStack.length === 0) return prev;
      announce('Redid stroke.');
      return redoStroke(prev);
    });
  }, [announce]);

  const handleClearBoard = useCallback(() => {
    if (history.strokes.length === 0) return;
    const clearedStrokesSnapshot = history.strokes;
    const thisClearToken = ++clearVersionRef.current;
    const targetScope = activeScopeRef.current;
    setHistory((prev) => clearBoard(prev));
    announce('Whiteboard cleared. Use Undo to restore.');
    pushUndoToast({
      title: 'Whiteboard cleared',
      description: 'Tap Undo within 5 seconds to restore all strokes.',
      tone: 'info',
      durationMs: 5000,
      onCommit: () => {},
      onUndo: () => {
        // Restore only if no subsequent stroke/edit/clear or scope change invalidated this clear action
        if (clearVersionRef.current !== thisClearToken || activeScopeRef.current !== targetScope) {
          return;
        }
        clearVersionRef.current += 1;
        setHistory({
          strokes: clearedStrokesSnapshot,
          redoStack: [],
          clearedSnapshot: null,
        });
        announce('Whiteboard strokes restored.');
      },
    });
  }, [history.strokes, announce, pushUndoToast]);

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

  // Keyboard shortcuts: P (Pen), H (Highlighter), E (Eraser), L (Laser), Ctrl/Cmd+Z (Undo), Ctrl/Cmd+Shift+Z (Redo), Esc (exit fullscreen/drawer)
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

      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const lower = e.key.toLowerCase();
      if (lower === 'p') {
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
      } else if (e.key === 'Escape') {
        if (focusFullscreen) {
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
  }, [handleUndo, handleRedo, focusFullscreen, mode, onCloseDrawer, announce]);

  function dismissIpadTip() {
    setIpadTipDismissed(true);
    try {
      globalThis.localStorage?.setItem(IPAD_TIP_DISMISSED_KEY, 'true');
    } catch {
      // Ignore
    }
  }

  const canUndo = history.strokes.length > 0;
  const canRedo = history.redoStack.length > 0;

  return (
    <section
      className={`ms-wb-shell ${mode === 'drawer' ? 'ms-wb-shell--drawer' : ''} ${
        focusFullscreen ? 'ms-wb-shell--fullscreen' : ''
      }`}
      aria-label="Classroom Whiteboard"
      data-testid="whiteboard-view"
    >
      <div className="pr-sr-only" role="status" aria-live="polite">
        {statusMessage}
      </div>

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
                    ? 'Pen-Only mode enabled. Palm touches are ignored on the canvas.'
                    : 'Touch and Pen drawing enabled.',
                );
                return next;
              });
            }}
            title={
              penOnly
                ? 'Palm rejection on: only Apple Pencil / stylus or mouse draws'
                : 'Touch + Pen: draw with finger, stylus, or mouse'
            }
          >
            <Hand size={16} strokeWidth={2} aria-hidden="true" />
            <span>{penOnly ? 'Pen-Only' : 'Touch + Pen'}</span>
          </button>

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

      {/* Calm toolbar: Tools, Swatches, Sizes, Templates */}
      <div className="ms-wb-toolbar" role="toolbar" aria-label="Whiteboard drawing controls">
        <div className="ms-wb-group" role="group" aria-label="Drawing tools">
          <button
            type="button"
            className={`ms-wb-tool-btn ${tool === 'pen' ? 'ms-wb-tool-btn--active' : ''}`}
            aria-pressed={tool === 'pen'}
            aria-label="Pen tool (P)"
            title="Pen (P)"
            onClick={() => setTool('pen')}
          >
            <PenTool size={20} strokeWidth={2} aria-hidden="true" />
            <span>Pen</span>
          </button>

          <button
            type="button"
            className={`ms-wb-tool-btn ${tool === 'highlighter' ? 'ms-wb-tool-btn--active' : ''}`}
            aria-pressed={tool === 'highlighter'}
            aria-label="Highlighter tool (H)"
            title="Highlighter (H)"
            onClick={() => setTool('highlighter')}
          >
            <Highlighter size={20} strokeWidth={2} aria-hidden="true" />
            <span>Highlight</span>
          </button>

          <button
            type="button"
            className={`ms-wb-tool-btn ${tool === 'eraser' ? 'ms-wb-tool-btn--active' : ''}`}
            aria-pressed={tool === 'eraser'}
            aria-label="Eraser tool (E)"
            title="Eraser (E)"
            onClick={() => setTool('eraser')}
          >
            <Eraser size={20} strokeWidth={2} aria-hidden="true" />
            <span>Eraser</span>
          </button>

          <button
            type="button"
            className={`ms-wb-tool-btn ${tool === 'laser' ? 'ms-wb-tool-btn--active' : ''}`}
            aria-pressed={tool === 'laser'}
            aria-label="Laser pointer (L)"
            title="Laser pointer (L)"
            onClick={() => setTool('laser')}
          >
            <Pointer size={20} strokeWidth={2} aria-hidden="true" />
            <span>Laser</span>
          </button>
        </div>

        <div className="ms-wb-divider" aria-hidden="true" />

        <div className="ms-wb-group ms-wb-swatches" role="group" aria-label="Ink color">
          {CALM_INK_SWATCHES.map((swatch) => {
            const active = color === swatch.hex && tool !== 'eraser' && tool !== 'laser';
            return (
              <button
                key={swatch.id}
                type="button"
                className={`ms-wb-swatch ${active ? 'ms-wb-swatch--active' : ''}`}
                aria-label={swatch.label}
                aria-pressed={active}
                title={swatch.label}
                onClick={() => {
                  setColor(swatch.hex);
                  if (tool === 'eraser' || tool === 'laser') {
                    setTool('pen');
                  }
                }}
              >
                <span
                  className="ms-wb-swatch-dot"
                  style={{ backgroundColor: swatch.hex }}
                  aria-hidden="true"
                />
              </button>
            );
          })}
        </div>

        <div className="ms-wb-divider" aria-hidden="true" />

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
              <span className={`ms-wb-size-dot ms-wb-size-dot--${preset}`} aria-hidden="true" />
              <span>{BRUSH_SIZE_CONFIG[preset].label}</span>
            </button>
          ))}
        </div>

        <div className="ms-wb-divider" aria-hidden="true" />

        <div className="ms-wb-group" role="group" aria-label="Background template">
          {TEMPLATE_OPTIONS.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              className={`ms-wb-tpl-btn ${template === tpl.id ? 'ms-wb-tpl-btn--active' : ''}`}
              aria-pressed={template === tpl.id}
              title={tpl.description}
              onClick={() => {
                setTemplate(tpl.id);
                announce(`${tpl.label} template selected.`);
              }}
            >
              {tpl.label}
            </button>
          ))}
        </div>
      </div>

      <WhiteboardCanvas
        ref={canvasHandleRef}
        strokes={history.strokes}
        tool={tool}
        color={color}
        sizePreset={sizePreset}
        template={template}
        penOnly={penOnly}
        onPenDetected={handlePenDetected}
        onCommitStroke={handleCommitStroke}
      />

      {!ipadTipDismissed && (
        <div className="ms-wb-tip-bar" role="note">
          <span>
            {autoPalmEngaged ? 'Apple Pencil detected — palm rejection is active. ' : ''}
            If rapid strokes drop on iPadOS, turn off{' '}
            <strong>Settings → Apple Pencil → Scribble</strong>.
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
