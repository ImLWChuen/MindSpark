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
                src="/assets/mindspark-logo-icon.svg"
                alt=""
                aria-hidden="true"
                className="ms-login-brand-icon"
              />
              <span className="ms-login-brand-text">MindSpark</span>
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
