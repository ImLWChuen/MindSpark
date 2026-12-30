import { useId, useRef, type HTMLAttributes, type ReactNode } from 'react';
import { useDialogFocus } from '@ui/motion/index.js';
import { HowToPlayTutorial, type HowToPlayTutorialProps } from './HowToPlayTutorial.js';

export interface HowToPlayDialogProps extends HowToPlayTutorialProps {
  heading: string;
  /** Extra control beside the heading, e.g. the educator's "Close preview" */
  headerAction?: ReactNode;
  /** Theme attributes, needed only when opened outside a learner-themed screen */
  themeProps?: HTMLAttributes<HTMLDivElement> & Record<`data-${string}`, string>;
}

/**
 * The how-to-play tutorial as a pop-up. Tapping outside does nothing on purpose: a stray
 * tap should not make the tutorial vanish. Skip, Escape and the last button close it.
 */
export function HowToPlayDialog({
  heading,
  headerAction,
  themeProps,
  ...tutorial
}: HowToPlayDialogProps) {
  const headingId = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useDialogFocus({ containerRef: dialogRef, onClose: tutorial.onFinish });

  return (
    <div
      className="lp-tutorial-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby={headingId}
      data-reduce-motion={tutorial.reduceMotion ? 'true' : 'false'}
    >
      <div
        {...themeProps}
        ref={dialogRef}
        tabIndex={-1}
        className="lp-tutorial-popup ms-sensory-root"
      >
        <div className="lp-tutorial-popup-bar">
          <h2 id={headingId}>{heading}</h2>
          {headerAction}
        </div>
        <HowToPlayTutorial {...tutorial} />
      </div>
    </div>
  );
}
