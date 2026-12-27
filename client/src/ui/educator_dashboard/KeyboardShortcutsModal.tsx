import { useRef } from 'react';
import { Keyboard, X } from 'lucide-react';
import { useDialogFocus } from '@ui/motion/index.js';

interface KeyboardShortcutsModalProps {
  onClose: () => void;
}

const SHORTCUT_GROUPS: ReadonlyArray<{
  heading: string;
  items: ReadonlyArray<{ keys: string[]; label: string }>;
}> = [
  {
    heading: 'Navigation & Classroom Controls',
    items: [
      { keys: ['/', 'Ctrl+K'], label: 'Focus global search' },
      { keys: ['Alt', 'W'], label: 'Open Classroom Whiteboard' },
      { keys: ['Alt', 'B'], label: 'Open Now → Next Board View' },
      { keys: ['Alt', 'C'], label: 'Toggle Classroom Calm mode' },
      { keys: ['?'], label: 'Show keyboard shortcuts' },
      { keys: ['Esc'], label: 'Close active dialog, menu, or overlay' },
    ],
  },
  {
    heading: 'Classroom Whiteboard',
    items: [
      { keys: ['P'], label: 'Pen tool' },
      { keys: ['H'], label: 'Highlighter tool' },
      { keys: ['E'], label: 'Eraser tool' },
      { keys: ['L'], label: 'Laser pointer' },
      { keys: ['Ctrl', 'Z'], label: 'Undo last stroke' },
      { keys: ['Ctrl', 'Shift', 'Z'], label: 'Redo stroke' },
    ],
  },
];

export function KeyboardShortcutsModal({ onClose }: KeyboardShortcutsModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useDialogFocus({ containerRef: dialogRef, onClose });

  return (
    <div
      className="ms-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ms-shortcuts-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="ms-modal-card ms-shortcuts-modal" ref={dialogRef} tabIndex={-1}>
        <div className="ms-modal-header">
          <div className="ms-icon-inline">
            <Keyboard size={20} strokeWidth={2} aria-hidden="true" />
            <h2 id="ms-shortcuts-title" className="ms-card-title">
              Keyboard shortcuts
            </h2>
          </div>
          <button
            type="button"
            className="ms-icon-btn"
            aria-label="Close keyboard shortcuts"
            onClick={onClose}
          >
            <X size={18} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>

        <div className="ms-shortcuts-groups">
          {SHORTCUT_GROUPS.map((group) => (
            <section key={group.heading} className="ms-shortcuts-group">
              <h3 className="ms-shortcuts-heading">{group.heading}</h3>
              <ul className="ms-shortcuts-list">
                {group.items.map((item) => (
                  <li key={item.label} className="ms-shortcuts-row">
                    <span>{item.label}</span>
                    <span className="ms-shortcuts-keys">
                      {item.keys.map((k) => (
                        <kbd key={k} className="ms-kbd">
                          {k}
                        </kbd>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
