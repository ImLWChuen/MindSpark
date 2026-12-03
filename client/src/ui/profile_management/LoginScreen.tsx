import { useEffect, useState, type FormEvent } from 'react';
import type { User } from '@shared/models/user.model.js';
import type { OAuthLinkRequiredResponse, OAuthProvidersConfig } from '@shared/types/auth.types.js';
import { profileService, type OAuthOutcome } from '@service/profile_service/index.js';
import { ApiClientError } from '@infra/error_handling/index.js';
import { AuthPanelLayout } from './AuthPanelLayout.js';

export type PublicAuthRoute = 'login' | 'register' | 'forgot-password' | 'terms' | 'privacy';

interface LoginScreenProps {
  onLoginSuccess: (user: User) => void;
  onNavigate: (route: PublicAuthRoute) => void;
  permissionNotice?: string | null;
  photoSrc?: string;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (cfg: {
            client_id: string;
            callback: (resp: { credential?: string }) => void;
          }) => void;
          prompt: (
            cb?: (notification: {
              isNotDisplayed: () => boolean;
              isSkippedMoment: () => boolean;
            }) => void,
          ) => void;
        };
      };
    };
    AppleID?: {
      auth?: {
        init: (cfg: {
          clientId: string;
          scope: string;
          redirectURI: string;
          usePopup: boolean;
        }) => void;
        signIn: () => Promise<{
          authorization?: { id_token?: string };
          user?: { name?: { firstName?: string; lastName?: string } };
        }>;
      };
    };
  }
}

function loadExternalScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing) {
      resolve();
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.head.appendChild(script);
  });
}

export function LoginScreen({
  onLoginSuccess,
  onNavigate,
  permissionNotice,
  photoSrc,
}: LoginScreenProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingNotice, setPendingNotice] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [providers, setProviders] = useState<OAuthProvidersConfig | null>(null);
  const [linkChallenge, setLinkChallenge] = useState<OAuthLinkRequiredResponse | null>(null);
  const [linkPassword, setLinkPassword] = useState('');

  useEffect(() => {
    let active = true;
    profileService
      .getOAuthProviders()
      .then((cfg) => {
        if (active) setProviders(cfg);
      })
      .catch(() => {
        // Provider discovery is optional; buttons still report unconfigured state cleanly.
      });
    return () => {
      active = false;
    };
  }, []);

  function applyOAuthOutcome(res: OAuthOutcome) {
    if (res.outcome === 'SESSION') {
      onLoginSuccess(res.user);
      return;
    }
    if (res.outcome === 'PENDING') {
      setPendingNotice(res.message);
      return;
    }
    setLinkChallenge(res.data);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (isSubmitting) return;
    setError(null);
    setPendingNotice(null);
    setIsSubmitting(true);
    try {
      const user = await profileService.login(username.trim(), password);
      onLoginSuccess(user);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError('Unable to reach server. Please check your connection.');
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleGoogleClick() {
    setError(null);
    setPendingNotice(null);
    if (!providers?.google.configured || !providers.google.clientId) {
      setError(
        'Google Sign-In is not configured yet. Add GOOGLE_CLIENT_ID to the server environment.',
      );
      return;
    }

    setIsSubmitting(true);
    try {
      await loadExternalScript('https://accounts.google.com/gsi/client');
      const googleId = window.google?.accounts?.id;
      if (!googleId) {
        throw new Error('Google Sign-In SDK did not initialize.');
      }

      await new Promise<void>((resolve, reject) => {
        googleId.initialize({
          client_id: providers.google.clientId!,
          callback: async (resp) => {
            try {
              if (!resp.credential) {
                reject(new Error('Google Sign-In was cancelled.'));
                return;
              }
              const outcome = await profileService.signInWithGoogle(resp.credential);
              applyOAuthOutcome(outcome);
              resolve();
            } catch (err) {
              reject(err);
            }
          },
        });
        googleId.prompt((notification) => {
          if (notification.isNotDisplayed() || notification.isSkippedMoment()) {
            reject(new Error('Google Sign-In prompt was closed or blocked by the browser.'));
          }
        });
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleAppleClick() {
    setError(null);
    setPendingNotice(null);
    if (!providers?.apple.configured || !providers.apple.clientId) {
      setError(
        'Sign in with Apple is not configured yet. Add APPLE_CLIENT_ID to the server environment.',
      );
      return;
    }

    setIsSubmitting(true);
    try {
      await loadExternalScript(
        'https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js',
      );
      const appleAuth = window.AppleID?.auth;
      if (!appleAuth) {
        throw new Error('Sign in with Apple SDK did not initialize.');
      }
      appleAuth.init({
        clientId: providers.apple.clientId,
        scope: 'name email',
        redirectURI: providers.apple.redirectUri ?? window.location.origin,
        usePopup: true,
      });
      const response = await appleAuth.signIn();
      const idToken = response.authorization?.id_token;
      if (!idToken) {
        throw new Error('Sign in with Apple was cancelled.');
      }
      const firstName = response.user?.name?.firstName ?? '';
      const lastName = response.user?.name?.lastName ?? '';
      const fullName = `${firstName} ${lastName}`.trim() || undefined;
      const outcome = await profileService.signInWithApple(idToken, fullName);
      applyOAuthOutcome(outcome);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in with Apple was cancelled or failed.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleLinkAccount(e: FormEvent) {
    e.preventDefault();
    if (!linkChallenge || isSubmitting) return;
    setError(null);
    setIsSubmitting(true);
    try {
      const user = await profileService.linkProviderAccount(linkChallenge.linkToken, linkPassword);
      onLoginSuccess(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to link account.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AuthPanelLayout sectionLabel="Sign in to MindSpark" photoSrc={photoSrc}>
      <h1 className="ms-login-heading">Welcome back!</h1>
      <p className="ms-login-subtitle">Sign in to your MindSpark account.</p>

      {permissionNotice && (
        <div className="ms-alert-error" role="alert">
          {permissionNotice}
        </div>
      )}

      {pendingNotice && (
        <div className="ms-alert-success" role="status">
          {pendingNotice}
        </div>
      )}

      {linkChallenge ? (
        <form onSubmit={handleLinkAccount}>
          <div className="ms-alert-success" role="status">
            {linkChallenge.message}
          </div>
          <div className="ms-login-field-group">
            <label htmlFor="link-password" className="ms-login-label">
              MindSpark password for {linkChallenge.email}
            </label>
            <div className="ms-login-input-wrap">
              <input
                id="link-password"
                type="password"
                autoComplete="current-password"
                required
                value={linkPassword}
                onChange={(e) => setLinkPassword(e.target.value)}
                placeholder="Enter your existing password"
                className="ms-login-input"
                style={{ paddingLeft: '14px' }}
              />
            </div>
          </div>
          {error && (
            <div role="alert" className="ms-alert-error">
              {error}
            </div>
          )}
          <button type="submit" disabled={isSubmitting} className="ms-login-submit">
            {isSubmitting ? 'Linking account…' : 'Verify & link account'}
          </button>
          <p className="ms-login-register-row">
            <button
              type="button"
              className="ms-login-inline-link"
              onClick={() => {
                setLinkChallenge(null);
                setLinkPassword('');
                setError(null);
              }}
            >
              Cancel linking
            </button>
          </p>
        </form>
      ) : (
        <>
          <form onSubmit={handleSubmit}>
            <div className="ms-login-field-group">
              <label htmlFor="login-username" className="ms-login-label">
                Email or username
              </label>
              <div className="ms-login-input-wrap">
                <svg
                  className="ms-login-field-icon"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                  <circle cx="12" cy="7" r="4" />
                </svg>
                <input
                  id="login-username"
                  name="username"
                  type="text"
                  autoComplete="username"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Enter your email or username"
                  className="ms-login-input"
                />
              </div>
            </div>

            <div className="ms-login-field-group">
              <div className="ms-login-label-row">
                <label htmlFor="login-password" className="ms-login-label">
                  Password
                </label>
                <button
                  type="button"
                  className="ms-login-inline-link"
                  onClick={() => onNavigate('forgot-password')}
                >
                  Forgot password?
                </button>
              </div>
              <div className="ms-login-input-wrap">
                <svg
                  className="ms-login-field-icon"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                  <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </svg>
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="ms-login-input ms-login-password-input"
                />
                <button
                  type="button"
                  className="ms-login-password-toggle"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((prev) => !prev)}
                >
                  {showPassword ? (
                    <svg
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                      <line x1="1" y1="1" x2="23" y2="23" />
                    </svg>
                  ) : (
                    <svg
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  )}
                </button>
              </div>
            </div>

            {error && (
              <div role="alert" className="ms-alert-error">
                {error}
              </div>
            )}

            <button type="submit" disabled={isSubmitting} className="ms-login-submit">
              {isSubmitting ? 'Signing in…' : 'Sign in'}
            </button>
          </form>

          <div className="ms-login-divider" aria-hidden="true">
            or
          </div>

          <div className="ms-oauth-stack">
            <button
              type="button"
              disabled={isSubmitting}
              className="ms-oauth-btn ms-oauth-btn--google"
              onClick={() => void handleGoogleClick()}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
              <span>Continue with Google</span>
            </button>

            <button
              type="button"
              disabled={isSubmitting}
              className="ms-oauth-btn ms-oauth-btn--apple"
              onClick={() => void handleAppleClick()}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M17.05 20.28c-.98.95-2.05.8-3.08.35-1.09-.46-2.09-.48-3.24 0-1.44.62-2.2.44-3.06-.35C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09l.01-.01ZM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25Z" />
              </svg>
              <span>Continue with Apple</span>
            </button>
          </div>

          <p className="ms-login-register-row">
            New to MindSpark?{' '}
            <button
              type="button"
              className="ms-login-inline-link"
              onClick={() => onNavigate('register')}
            >
              Create an account
            </button>
          </p>
        </>
      )}

      <footer className="ms-login-legal-footer">
        <button type="button" className="ms-login-legal-link" onClick={() => onNavigate('terms')}>
          Terms of Service
        </button>
        <button type="button" className="ms-login-legal-link" onClick={() => onNavigate('privacy')}>
          Privacy Policy
        </button>
      </footer>
    </AuthPanelLayout>
  );
}
