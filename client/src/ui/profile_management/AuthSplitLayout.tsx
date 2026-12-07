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
      {iconOnly ? (
        <>
          <img
            src="/assets/mindspark-logo-icon.svg"
            alt="MindSpark"
            className="ms-wordmark-icon-img ms-wordmark--light-only"
          />
          <img
            src="/assets/mindspark-logo-icon-dark.svg"
            alt="MindSpark"
            className="ms-wordmark-icon-img ms-wordmark--dark-only"
          />
        </>
      ) : (
        <>
          <img
            src="/assets/mindspark-logo-wordmark.svg"
            alt="MindSpark"
            className="ms-wordmark-img ms-wordmark--light-only"
          />
          <img
            src="/assets/mindspark-logo-wordmark-dark.svg"
            alt="MindSpark"
            className="ms-wordmark-img ms-wordmark--dark-only"
          />
        </>
      )}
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
