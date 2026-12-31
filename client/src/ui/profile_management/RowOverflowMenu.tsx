import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { MoreVertical } from 'lucide-react';

export interface RowOverflowAction {
  id: string;
  label: string;
  ariaLabel?: string;
  icon?: ReactNode;
  tone?: 'default' | 'primary' | 'danger';
  disabled?: boolean;
  onSelect: () => void;
}

export interface RowOverflowMenuProps {
  /** Accessible label for the 3-dot trigger button, e.g. "Actions for Cikgu Amina". */
  triggerLabel: string;
  actions: RowOverflowAction[];
}

const MENU_WIDTH = 224;
const VIEWPORT_MARGIN = 12;

/**
 * Mobile & iPadOS Safari optimized 3-dot overflow menu.
 * - Portaled to document.body so parent overflow:hidden never clips it.
 * - Auto-flips vertically and clamps horizontally inside the viewport.
 * - Minimum 44x44px touch target on trigger and all menu items.
 * - Stops event propagation so row taps never conflict.
 */
export function RowOverflowMenu({ triggerLabel, actions }: RowOverflowMenuProps) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; flipped: boolean }>({
    top: 0,
    left: 0,
    flipped: false,
  });
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const menuId = useId();

  function computePosition() {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const measuredHeight = menuRef.current?.offsetHeight || actions.length * 48 + 16;
    const measuredWidth = menuRef.current?.offsetWidth || MENU_WIDTH;

    const spaceBelow = vh - rect.bottom - VIEWPORT_MARGIN;
    const spaceAbove = rect.top - VIEWPORT_MARGIN;
    const flipped = spaceBelow < measuredHeight && spaceAbove > spaceBelow;

    let top = flipped ? rect.top - measuredHeight - 6 : rect.bottom + 6;
    top = Math.max(VIEWPORT_MARGIN, Math.min(top, vh - measuredHeight - VIEWPORT_MARGIN));

    let left = rect.right - measuredWidth;
    left = Math.max(VIEWPORT_MARGIN, Math.min(left, vw - measuredWidth - VIEWPORT_MARGIN));

    setCoords({ top, left, flipped });
  }

  useLayoutEffect(() => {
    if (!open) return;
    computePosition();
  }, [open, actions.length]);

  useEffect(() => {
    if (!open) return;
    function handleOutsidePointer(e: MouseEvent | TouchEvent) {
      const target = e.target as Node | null;
      if (target && (triggerRef.current?.contains(target) || menuRef.current?.contains(target))) {
        return;
      }
      setOpen(false);
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
    function handleReposition() {
      computePosition();
    }

    document.addEventListener('pointerdown', handleOutsidePointer, true);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      document.removeEventListener('pointerdown', handleOutsidePointer, true);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [open]);

  if (actions.length === 0) return null;

  return (
    <div
      className="ms-overflow-wrap"
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <button
        ref={triggerRef}
        type="button"
        className={`ms-overflow-trigger ${open ? 'ms-overflow-trigger--open' : ''}`}
        aria-label={triggerLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
      >
        <MoreVertical size={20} strokeWidth={2.2} aria-hidden="true" />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            id={menuId}
            role="menu"
            aria-label={triggerLabel}
            className={`ms-overflow-menu ${coords.flipped ? 'ms-overflow-menu--flipped' : ''}`}
            style={{
              top: `${coords.top}px`,
              left: `${coords.left}px`,
            }}
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
          >
            {actions.map((action) => (
              <button
                key={action.id}
                type="button"
                role="menuitem"
                aria-label={action.ariaLabel ?? action.label}
                disabled={action.disabled}
                className={`ms-overflow-item ${
                  action.tone === 'danger'
                    ? 'ms-overflow-item--danger'
                    : action.tone === 'primary'
                      ? 'ms-overflow-item--primary'
                      : ''
                }`}
                onClick={(e) => {
                  e.stopPropagation();
                  setOpen(false);
                  action.onSelect();
                }}
              >
                {action.icon && (
                  <span className="ms-overflow-item-icon" aria-hidden="true">
                    {action.icon}
                  </span>
                )}
                <span>{action.label}</span>
              </button>
            ))}
          </div>,
          document.body,
        )}
    </div>
  );
}
