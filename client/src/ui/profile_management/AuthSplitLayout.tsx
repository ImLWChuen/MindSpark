import type { ReactNode } from 'react';
import './AuthSplitLayout.css';

export const DEFAULT_HERO_ARTWORK_SRC = '/assets/mindspark-hero.jpg';

interface AuthSplitLayoutProps {
  variant: 'login' | 'register';
  artworkSrc?: string;
  children: ReactNode;
}

export function MindSparkWordmark({ iconOnly = false }: { iconOnly?: boolean } = {}) {
  return (
    <div className="ms-wordmark">
      <span className="ms-wordmark-spark" aria-hidden="true">
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M9.5 2A2.5 2.5 0 0 1 12 4.5v15a2.5 2.5 0 0 1-4.96.44 2.5 2.5 0 0 1-2.96-3.08 3 3 0 0 1-.34-5.58 2.5 2.5 0 0 1 1.32-4.24 2.5 2.5 0 0 1 4.44-1.54Z" />
          <path d="M14.5 2A2.5 2.5 0 0 0 12 4.5v15a2.5 2.5 0 0 0 4.96.44 2.5 2.5 0 0 0 2.96-3.08 3 3 0 0 0 .34-5.58 2.5 2.5 0 0 0-1.32-4.24 2.5 2.5 0 0 0-4.44-1.54Z" />
        </svg>
      </span>
      {!iconOnly && <span>MindSpark</span>}
    </div>
  );
}

export function AuthSplitLayout({
  variant,
  artworkSrc = DEFAULT_HERO_ARTWORK_SRC,
  children,
}: AuthSplitLayoutProps) {
  return (
    <div className="ms-auth-page">
      <aside className="ms-auth-art-pane" aria-hidden="true">
        <MindSparkWordmark />
        <div className="ms-auth-art-frame">
          <img src={artworkSrc} alt="" className="ms-auth-art-img" loading="eager" />
        </div>
      </aside>

      <section className="ms-auth-form-pane">
        <div className="ms-auth-mobile-wordmark">
          <MindSparkWordmark />
        </div>
        <div
          className={`ms-auth-card ${
            variant === 'register' ? 'ms-auth-card--register' : 'ms-auth-card--login'
          }`}
        >
          {children}
        </div>
      </section>
    </div>
  );
}
