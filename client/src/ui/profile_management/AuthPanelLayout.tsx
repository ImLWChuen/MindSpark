import type { ReactNode } from 'react';
import './LoginPanel.css';

export const LOGIN_HERO_PHOTO_SRC = '/assets/educator-tablet-session.jpg';

interface AuthPanelLayoutProps {
  children: ReactNode;
  photoSrc?: string;
  sectionLabel: string;
  mediaPosition?: 'left' | 'right';
}

export function AuthPanelLayout({
  children,
  photoSrc = LOGIN_HERO_PHOTO_SRC,
  sectionLabel,
  mediaPosition = 'left',
}: AuthPanelLayoutProps) {
  return (
    <main className="ms-login-canvas">
      <div
        className={`ms-login-panel ${
          mediaPosition === 'right' ? 'ms-login-panel--media-right' : ''
        }`}
      >
        <div className="ms-login-media-col" aria-hidden="true">
          <div className="ms-login-photo-wrap">
            <img src={photoSrc} alt="" className="ms-login-photo" loading="eager" />
            <div className="ms-login-photo-scrim" />
            <div className="ms-login-brand">
              <img
                src="/assets/mindspark-logo-wordmark.svg"
                alt="MindSpark"
                className="ms-login-brand-img ms-login-brand-img--light-only"
              />
              <img
                src="/assets/mindspark-logo-wordmark-dark.svg"
                alt="MindSpark"
                className="ms-login-brand-img ms-login-brand-img--dark-only"
              />
            </div>
          </div>
        </div>

        <section className="ms-login-form-col" aria-label={sectionLabel}>
          <div className="ms-login-form-wrap">{children}</div>
        </section>
      </div>
    </main>
  );
}
