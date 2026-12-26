import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AlertCircle, CheckCircle2, Info, RotateCcw, X } from 'lucide-react';

export type ToastTone = 'info' | 'success' | 'error';

export interface ToastInput {
  title: string;
  description?: string;
  tone?: ToastTone;
  durationMs?: number;
}

export interface UndoToastInput extends ToastInput {
  undoLabel?: string;
  /** Delayed destructive/stateful commit executed when the toast timer completes or page exits. */
  onCommit: () => Promise<void> | void;
  /** Rollback callback executed when Undo is clicked or if onCommit throws. */
  onUndo: () => void;
  /** Optional custom message if delayed commit fails. */
  commitErrorTitle?: string;
}

interface ActiveToast {
  id: string;
  title: string;
  description?: string;
  tone: ToastTone;
  durationMs: number;
  undoLabel?: string;
  paused: boolean;
  hasUndo: boolean;
}

interface PendingCommitRecord {
  remainingMs: number;
  startedAt: number;
  timerId: number | null;
  committed: boolean;
  onCommit?: () => Promise<void> | void;
  onUndo?: () => void;
  commitErrorTitle?: string;
}

interface ToastContextValue {
  pushToast: (input: ToastInput) => string;
  pushUndoToast: (input: UndoToastInput) => string;
  dismissToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const FALLBACK_CONTEXT: ToastContextValue = {
  pushToast: () => '',
  pushUndoToast: (input) => {
    void Promise.resolve()
      .then(() => input.onCommit())
      .catch(() => input.onUndo());
    return '';
  },
  dismissToast: () => {},
};

export function useToast(): ToastContextValue {
  return useContext(ToastContext) ?? FALLBACK_CONTEXT;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ActiveToast[]>([]);
  const recordsRef = useRef<Map<string, PendingCommitRecord>>(new Map());
  const counterRef = useRef(0);

  const removeToastFromState = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (input: ToastInput): string => {
      const id = `ms-toast-${++counterRef.current}`;
      const durationMs = input.durationMs ?? 4000;
      const timerId = window.setTimeout(() => {
        recordsRef.current.delete(id);
        removeToastFromState(id);
      }, durationMs);

      recordsRef.current.set(id, {
        remainingMs: durationMs,
        startedAt: Date.now(),
        timerId,
        committed: true,
      });

      setToasts((prev) => [
        ...prev.slice(-3),
        {
          id,
          title: input.title,
          description: input.description,
          tone: input.tone ?? 'info',
          durationMs,
          paused: false,
          hasUndo: false,
        },
      ]);
      return id;
    },
    [removeToastFromState],
  );

  const commitToast = useCallback(
    (id: string) => {
      const rec = recordsRef.current.get(id);
      if (!rec) {
        removeToastFromState(id);
        return;
      }
      if (rec.timerId !== null) {
        window.clearTimeout(rec.timerId);
        rec.timerId = null;
      }
      recordsRef.current.delete(id);
      removeToastFromState(id);

      if (!rec.committed && rec.onCommit) {
        rec.committed = true;
        void Promise.resolve()
          .then(() => rec.onCommit?.())
          .catch((err: unknown) => {
            rec.onUndo?.();
            pushToast({
              title: rec.commitErrorTitle ?? 'Action could not be completed',
              description:
                err instanceof Error ? err.message : 'Restored the previous item automatically.',
              tone: 'error',
              durationMs: 5000,
            });
          });
      }
    },
    [pushToast, removeToastFromState],
  );

  const pushUndoToast = useCallback(
    (input: UndoToastInput): string => {
      const id = `ms-toast-${++counterRef.current}`;
      const durationMs = input.durationMs ?? 5000;
      const timerId = window.setTimeout(() => {
        commitToast(id);
      }, durationMs);

      recordsRef.current.set(id, {
        remainingMs: durationMs,
        startedAt: Date.now(),
        timerId,
        committed: false,
        onCommit: input.onCommit,
        onUndo: input.onUndo,
        commitErrorTitle: input.commitErrorTitle,
      });

      setToasts((prev) => [
        ...prev.slice(-3),
        {
          id,
          title: input.title,
          description: input.description,
          tone: input.tone ?? 'info',
          durationMs,
          undoLabel: input.undoLabel ?? 'Undo',
          paused: false,
          hasUndo: true,
        },
      ]);
      return id;
    },
    [commitToast],
  );

  const handleUndo = useCallback(
    (id: string) => {
      const rec = recordsRef.current.get(id);
      if (rec) {
        if (rec.timerId !== null) window.clearTimeout(rec.timerId);
        rec.committed = true;
        recordsRef.current.delete(id);
        rec.onUndo?.();
      }
      removeToastFromState(id);
    },
    [removeToastFromState],
  );

  const dismissToast = useCallback(
    (id: string) => {
      commitToast(id);
    },
    [commitToast],
  );

  const pauseToast = useCallback((id: string) => {
    const rec = recordsRef.current.get(id);
    if (!rec || rec.timerId === null) return;
    window.clearTimeout(rec.timerId);
    rec.timerId = null;
    const elapsed = Date.now() - rec.startedAt;
    rec.remainingMs = Math.max(400, rec.remainingMs - elapsed);
    setToasts((prev) => prev.map((t) => (t.id === id ? { ...t, paused: true } : t)));
  }, []);

  const resumeToast = useCallback(
    (id: string) => {
      const rec = recordsRef.current.get(id);
      if (!rec || rec.timerId !== null) return;
      rec.startedAt = Date.now();
      rec.timerId = window.setTimeout(() => {
        commitToast(id);
      }, rec.remainingMs);
      setToasts((prev) => prev.map((t) => (t.id === id ? { ...t, paused: false } : t)));
    },
    [commitToast],
  );

  // Flush any pending delayed commits safely on pagehide or provider unmount
  useEffect(() => {
    function flushPending() {
      const ids = Array.from(recordsRef.current.keys());
      for (const id of ids) {
        const rec = recordsRef.current.get(id);
        if (!rec) continue;
        if (rec.timerId !== null) {
          window.clearTimeout(rec.timerId);
          rec.timerId = null;
        }
        if (!rec.committed && rec.onCommit) {
          rec.committed = true;
          try {
            void rec.onCommit();
          } catch {
            // Best-effort flush during page exit
          }
        }
        recordsRef.current.delete(id);
      }
    }

    window.addEventListener('pagehide', flushPending);
    return () => {
      window.removeEventListener('pagehide', flushPending);
      flushPending();
    };
  }, []);

  return (
    <ToastContext.Provider value={{ pushToast, pushUndoToast, dismissToast }}>
      {children}
      {toasts.length > 0 && (
        <div
          className="ms-toast-viewport"
          aria-live="polite"
          aria-relevant="additions text"
          aria-label="Notifications and undo actions"
        >
          {toasts.map((toast) => (
            <div
              key={toast.id}
              role={toast.tone === 'error' ? 'alert' : 'status'}
              className={`ms-toast ms-toast--${toast.tone} ${toast.paused ? 'ms-toast--paused' : ''}`}
              onMouseEnter={() => pauseToast(toast.id)}
              onMouseLeave={() => resumeToast(toast.id)}
              onFocus={() => pauseToast(toast.id)}
              onBlur={() => resumeToast(toast.id)}
            >
              <div className="ms-toast-body">
                <span className="ms-toast-icon" aria-hidden="true">
                  {toast.tone === 'error' ? (
                    <AlertCircle size={18} strokeWidth={2} />
                  ) : toast.tone === 'success' ? (
                    <CheckCircle2 size={18} strokeWidth={2} />
                  ) : (
                    <Info size={18} strokeWidth={2} />
                  )}
                </span>
                <div className="ms-toast-text">
                  <p className="ms-toast-title">{toast.title}</p>
                  {toast.description && <p className="ms-toast-desc">{toast.description}</p>}
                </div>
              </div>

              <div className="ms-toast-actions">
                {toast.hasUndo && (
                  <button
                    type="button"
                    className="ms-toast-undo-btn"
                    onClick={() => handleUndo(toast.id)}
                  >
                    <span className="ms-icon-inline">
                      <RotateCcw size={13} strokeWidth={2.2} aria-hidden="true" />
                      <span>{toast.undoLabel ?? 'Undo'}</span>
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  className="ms-toast-close-btn"
                  aria-label="Dismiss notification"
                  onClick={() => dismissToast(toast.id)}
                >
                  <X size={15} strokeWidth={2.2} aria-hidden="true" />
                </button>
              </div>

              <div className="ms-toast-progress" aria-hidden="true">
                <div
                  className="ms-toast-progress-bar"
                  style={{ animationDuration: `${toast.durationMs}ms` }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </ToastContext.Provider>
  );
}
