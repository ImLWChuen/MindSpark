import { useEffect, useRef, type RefObject } from 'react';

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Module-level LIFO stack so only the topmost mounted dialog responds to Escape/Tab. */
const activeDialogStack: symbol[] = [];

interface UseDialogFocusOptions {
  containerRef: RefObject<HTMLElement | null>;
  onClose?: () => void;
  closeDisabled?: boolean;
  initialFocusSelector?: string;
}

/**
 * Moves focus into an open dialog once on mount, traps Tab / Shift+Tab inside it,
 * lets only the topmost dialog handle Escape, and restores focus to the triggering
 * element on unmount without re-initializing when callbacks or closeDisabled change.
 */
export function useDialogFocus({
  containerRef,
  onClose,
  closeDisabled = false,
  initialFocusSelector,
}: UseDialogFocusOptions): void {
  const onCloseRef = useRef(onClose);
  const closeDisabledRef = useRef(closeDisabled);
  const initialSelectorRef = useRef(initialFocusSelector);

  onCloseRef.current = onClose;
  closeDisabledRef.current = closeDisabled;
  initialSelectorRef.current = initialFocusSelector;

  useEffect(() => {
    const dialogToken = Symbol('dialog');
    activeDialogStack.push(dialogToken);

    const previouslyFocused = document.activeElement as HTMLElement | null;
    const container = containerRef.current;

    const getFocusable = () =>
      Array.from(container?.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR) ?? []).filter(
        (el) =>
          el.offsetParent !== null ||
          el.getClientRects().length > 0 ||
          el === document.activeElement,
      );

    if (container) {
      const selector = initialSelectorRef.current;
      const preferred = selector ? container.querySelector<HTMLElement>(selector) : null;
      const focusables = getFocusable();
      (preferred ?? focusables[0] ?? container).focus();
    }

    function handleKeyDown(e: KeyboardEvent) {
      // Only the topmost mounted dialog owns Escape and Tab trapping
      if (activeDialogStack[activeDialogStack.length - 1] !== dialogToken) {
        return;
      }

      if (e.key === 'Escape' && onCloseRef.current && !closeDisabledRef.current) {
        e.preventDefault();
        e.stopImmediatePropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab' || !container) return;
      const items = getFocusable();
      if (items.length === 0) {
        e.preventDefault();
        container.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (
        e.shiftKey &&
        (document.activeElement === first ||
          document.activeElement === container ||
          !container.contains(document.activeElement))
      ) {
        e.preventDefault();
        last.focus();
      } else if (
        !e.shiftKey &&
        (document.activeElement === last || !container.contains(document.activeElement))
      ) {
        e.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      const idx = activeDialogStack.lastIndexOf(dialogToken);
      if (idx !== -1) activeDialogStack.splice(idx, 1);
      if (previouslyFocused && typeof previouslyFocused.focus === 'function') {
        previouslyFocused.focus();
      }
    };
  }, [containerRef]);
}
