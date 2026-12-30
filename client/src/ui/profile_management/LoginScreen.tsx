import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Eye, EyeOff, Lock, Mail, QrCode } from 'lucide-react';
import type { Student } from '@shared/models/student.model.js';
import type { User } from '@shared/models/user.model.js';
import type {
  OAuthConsentRequiredResponse,
  OAuthLinkRequiredResponse,
  OAuthProvidersConfig,
} from '@shared/types/auth.types.js';
import { learnerAuthService } from '@service/learner_auth/index.js';
import { profileService, type OAuthOutcome } from '@service/profile_service/index.js';
import { ApiClientError } from '@infra/error_handling/index.js';
import { InlineFieldError, MorphButton, useDenialShake } from '@ui/motion/index.js';
import { AuthPanelLayout } from './AuthPanelLayout.js';
import { LegalConsentModal } from './LegalConsentModal.js';
import { startAppleProviderFlow, startGoogleProviderFlow } from './oauthClient.js';

export type PublicAuthRoute =
  'login' | 'register' | 'forgot-password' | 'terms' | 'privacy' | 'learner-login';

function extractQrToken(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const match = /[?&#]qr=([^&#]+)/i.exec(trimmed);
  if (match?.[1]) {
    try {
      return decodeURIComponent(match[1]).trim();
    } catch {
      return match[1].trim();
    }
  }
  return trimmed;
}

interface LoginScreenProps {
  onLoginSuccess: (user: User) => void;
  onLearnerLoginSuccess?: (student: Student) => void;
  onNavigate: (route: PublicAuthRoute) => void;
  permissionNotice?: string | null;
  initialOAuthCode?: string;
  onOAuthCodeConsumed?: () => void;
  photoSrc?: string;
}

export function LoginScreen({
  onLoginSuccess,
  onLearnerLoginSuccess,
  onNavigate,
  permissionNotice,
  initialOAuthCode,
  onOAuthCodeConsumed,
  photoSrc,
}: LoginScreenProps) {
  const [accountChannel, setAccountChannel] = useState<'staff' | 'learner'>('staff');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showQrPanel, setShowQrPanel] = useState(false);
  const [qrInput, setQrInput] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ username?: string; password?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [pendingNotice, setPendingNotice] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [providers, setProviders] = useState<OAuthProvidersConfig | null>(null);
  const [linkChallenge, setLinkChallenge] = useState<OAuthLinkRequiredResponse | null>(null);
  const [linkPassword, setLinkPassword] = useState('');
  const [consentChallenge, setConsentChallenge] = useState<OAuthConsentRequiredResponse | null>(
    null,
  );
  const [consentMode, setConsentMode] = useState<'link' | 'register'>('link');
  const [consentLinkUsername, setConsentLinkUsername] = useState('');
  const [consentLinkPassword, setConsentLinkPassword] = useState('');
  const [oauthConsentChecked, setOauthConsentChecked] = useState(false);
  const [activeLegalModal, setActiveLegalModal] = useState<'terms' | 'privacy' | null>(null);

  const usernameRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const redeemedCodeRef = useRef<string | null>(null);
  const { shakeClassName, triggerShake } = useDenialShake();

  useEffect(() => {
    if (!initialOAuthCode || redeemedCodeRef.current === initialOAuthCode) return;
    redeemedCodeRef.current = initialOAuthCode;
    let active = true;
    setError(null);
    setPendingNotice(null);
    setIsSubmitting(true);

    profileService
      .redeemOAuthHandoff(initialOAuthCode)
      .then((outcome) => {
        if (!active) return;
        applyOAuthOutcome(outcome);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to complete sign-in. Please try signing in again.',
        );
      })
      .finally(() => {
        if (active) {
          setIsSubmitting(false);
          onOAuthCodeConsumed?.();
        }
      });

    return () => {
      active = false;
    };
  }, [initialOAuthCode]);

  useEffect(() => {
    let active = true;
    profileService
      .getOAuthProviders()
      .then((cfg) => {
        if (active) setProviders(cfg);
      })
      .catch(() => {
        // Provider discovery is optional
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
    if (res.outcome === 'CONSENT_REQUIRED') {
      setOauthConsentChecked(false);
      setConsentMode('link');
      setConsentLinkUsername('');
      setConsentLinkPassword('');
      setConsentChallenge(res.data);
      return;
    }
    setLinkChallenge(res.data);
  }

  const isLearnerMode = accountChannel === 'learner';
  const isStaffUiVisible = !isLearnerMode && !showQrPanel;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (isSubmitting) return;
    setError(null);
    setPendingNotice(null);

    const id = username.trim();
    const nextErrors: { username?: string; password?: string } = {};
    if (!id) {
      nextErrors.username = isLearnerMode
        ? 'Enter your Student ID.'
        : 'Enter your email or username.';
    } else if (!isLearnerMode && id.includes('@') && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(id)) {
      nextErrors.username = 'Enter a valid email address.';
    }
    if (!password) {
      nextErrors.password = isLearnerMode ? 'Enter your PIN.' : 'Enter your password.';
    }
    setFieldErrors(nextErrors);

    if (nextErrors.username) {
      triggerShake();
      usernameRef.current?.focus();
      return;
    }
    if (nextErrors.password) {
      triggerShake();
      passwordRef.current?.focus();
      return;
    }

    setIsSubmitting(true);
    try {
      if (!isLearnerMode) {
        const user = await profileService.login(id, password);
        onLoginSuccess(user);
      } else {
        const student = await learnerAuthService.loginWithUsernamePin(id, password);
        if (onLearnerLoginSuccess) {
          onLearnerLoginSuccess(student);
        } else {
          onNavigate('learner-login');
        }
      }
    } catch (err) {
      triggerShake();
      if (!isLearnerMode) {
        if (err instanceof ApiClientError) {
          setError(err.message);
        } else {
          setError('Unable to reach server. Please check your connection.');
        }
      } else {
        setError('Hmm, that Student ID or PIN did not match. Please try again or ask a helper.');
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleQrSubmit(e: FormEvent) {
    e.preventDefault();
    if (isSubmitting) return;
    const token = extractQrToken(qrInput);
    if (!token) {
      setError('Paste your QR sign-in code or link from your teacher.');
      return;
    }
    setError(null);
    setPendingNotice(null);
    setIsSubmitting(true);
    try {
      const student = await learnerAuthService.loginWithQrToken(token);
      if (onLearnerLoginSuccess) {
        onLearnerLoginSuccess(student);
      } else {
        onNavigate('learner-login');
      }
    } catch {
      triggerShake();
      setError('That QR sign-in code did not work. Please ask your teacher for a new one.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleGoogleClick() {
    if (isSubmitting) return;
    setError(null);
    setPendingNotice(null);
    setIsSubmitting(true);
    try {
      const outcome = await startGoogleProviderFlow(providers);
      applyOAuthOutcome(outcome);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleAppleClick() {
    if (isSubmitting) return;
    setError(null);
    setPendingNotice(null);
    setIsSubmitting(true);
    try {
      const outcome = await startAppleProviderFlow(providers);
      applyOAuthOutcome(outcome);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Apple sign-in was cancelled or failed.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleCompleteOAuthConsent(e: FormEvent) {
    e.preventDefault();
    if (!consentChallenge || !oauthConsentChecked || isSubmitting) return;
    setError(null);
    setIsSubmitting(true);
    try {
      const res = await profileService.completeOAuthRegistration(consentChallenge.consentToken);
      setConsentChallenge(null);
      setOauthConsentChecked(false);
      setPendingNotice(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete registration.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleLinkExistingFromConsent(e: FormEvent) {
    e.preventDefault();
    if (!consentChallenge || isSubmitting) return;
    if (!consentLinkUsername.trim() || !consentLinkPassword) {
      setError('Enter your existing MindSpark email or username and original password.');
      return;
    }
    setError(null);
    setIsSubmitting(true);
    try {
      const user = await profileService.linkExistingAccountWithConsent(
        consentChallenge.consentToken,
        consentLinkUsername,
        consentLinkPassword,
      );
      onLoginSuccess(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to link account.');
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

      {consentChallenge ? (
        consentMode === 'link' ? (
          <form onSubmit={handleLinkExistingFromConsent}>
            <div className="ms-alert-success" role="status">
              Signed in with {consentChallenge.provider === 'google' ? 'Google' : 'Apple'} (
              {consentChallenge.email}). Enter your existing MindSpark email or username and
              original password once to link your account and sign in automatically.
            </div>
            <div className="ms-login-field-group">
              <label htmlFor="consent-link-username" className="ms-login-label">
                Existing MindSpark email or username
              </label>
              <div className="ms-login-input-wrap">
                <input
                  id="consent-link-username"
                  type="text"
                  autoComplete="username"
                  required
                  value={consentLinkUsername}
                  onChange={(e) => setConsentLinkUsername(e.target.value)}
                  placeholder="e.g. name@student.usm.my"
                  className="ms-login-input"
                  style={{ paddingLeft: '14px' }}
                />
              </div>
            </div>
            <div className="ms-login-field-group">
              <label htmlFor="consent-link-password" className="ms-login-label">
                Original MindSpark password
              </label>
              <div className="ms-login-input-wrap">
                <input
                  id="consent-link-password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={consentLinkPassword}
                  onChange={(e) => setConsentLinkPassword(e.target.value)}
                  placeholder="Enter your original password"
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
              {isSubmitting ? 'Signing in & linking…' : 'Sign in & link account'}
            </button>
            <p className="ms-login-register-row">
              New to MindSpark?{' '}
              <button
                type="button"
                className="ms-login-inline-link"
                onClick={() => {
                  setError(null);
                  setConsentMode('register');
                }}
              >
                Request a new educator account
              </button>
            </p>
            <p className="ms-login-register-row" style={{ marginTop: '8px' }}>
              <button
                type="button"
                className="ms-login-inline-link"
                onClick={() => {
                  setConsentChallenge(null);
                  setConsentLinkUsername('');
                  setConsentLinkPassword('');
                  setError(null);
                }}
              >
                Cancel
              </button>
            </p>
          </form>
        ) : (
          <form onSubmit={handleCompleteOAuthConsent}>
            <div className="ms-alert-success" role="status">
              {consentChallenge.message}
            </div>
            <div className="ms-checkbox-row">
              <input
                id="oauth-consent-checkbox"
                type="checkbox"
                className="ms-checkbox-input"
                checked={oauthConsentChecked}
                onChange={(e) => setOauthConsentChecked(e.target.checked)}
              />
              <label htmlFor="oauth-consent-checkbox">
                I agree to the{' '}
                <button
                  type="button"
                  className="ms-login-inline-link"
                  onClick={() => setActiveLegalModal('terms')}
                >
                  Terms of Service
                </button>{' '}
                &amp;{' '}
                <button
                  type="button"
                  className="ms-login-inline-link"
                  onClick={() => setActiveLegalModal('privacy')}
                >
                  Privacy Policy
                </button>
                .
              </label>
            </div>
            {error && (
              <div role="alert" className="ms-alert-error" style={{ marginTop: '16px' }}>
                {error}
              </div>
            )}
            <button
              type="submit"
              disabled={isSubmitting || !oauthConsentChecked}
              className="ms-login-submit"
            >
              {isSubmitting ? 'Submitting request…' : 'Complete registration'}
            </button>
            <p className="ms-login-register-row">
              Already have a MindSpark account?{' '}
              <button
                type="button"
                className="ms-login-inline-link"
                onClick={() => {
                  setError(null);
                  setConsentMode('link');
                }}
              >
                Sign in with your original password
              </button>
            </p>
            <p className="ms-login-register-row" style={{ marginTop: '8px' }}>
              <button
                type="button"
                className="ms-login-inline-link"
                onClick={() => {
                  setConsentChallenge(null);
                  setOauthConsentChecked(false);
                  setError(null);
                }}
              >
                Cancel
              </button>
            </p>
          </form>
        )
      ) : linkChallenge ? (
        <form onSubmit={handleLinkAccount}>
          <div className="ms-alert-success" role="status">
            We found your MindSpark account ({linkChallenge.email}). Enter your original password
            once to link {linkChallenge.provider === 'google' ? 'Google' : 'Apple'} and sign in
            automatically.
          </div>
          <div className="ms-login-field-group">
            <label htmlFor="link-password" className="ms-login-label">
              Original MindSpark password for {linkChallenge.email}
            </label>
            <div className="ms-login-input-wrap">
              <input
                id="link-password"
                type="password"
                autoComplete="current-password"
                required
                value={linkPassword}
                onChange={(e) => setLinkPassword(e.target.value)}
                placeholder="Enter your original password"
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
            {isSubmitting ? 'Signing in & linking…' : 'Sign in & link account'}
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
          <div
            role="tablist"
            aria-label="Account type"
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '6px',
              padding: '4px',
              borderRadius: '12px',
              background: '#f1f5f9',
              border: '1px solid #e2e8f0',
              marginBottom: '16px',
            }}
          >
            <button
              type="button"
              role="tab"
              aria-selected={!isLearnerMode}
              onClick={() => {
                setAccountChannel('staff');
                setFieldErrors({});
                setError(null);
              }}
              style={{
                minHeight: '40px',
                borderRadius: '9px',
                border: 'none',
                fontWeight: 600,
                fontSize: '0.88rem',
                cursor: 'pointer',
                background: !isLearnerMode ? '#ffffff' : 'transparent',
                color: !isLearnerMode ? '#1d4ed8' : '#475569',
                boxShadow: !isLearnerMode ? '0 1px 3px rgba(15, 23, 42, 0.1)' : 'none',
              }}
            >
              Educator / Admin
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={isLearnerMode}
              onClick={() => {
                setAccountChannel('learner');
                setFieldErrors({});
                setError(null);
              }}
              style={{
                minHeight: '40px',
                borderRadius: '9px',
                border: 'none',
                fontWeight: 600,
                fontSize: '0.88rem',
                cursor: 'pointer',
                background: isLearnerMode ? '#ffffff' : 'transparent',
                color: isLearnerMode ? '#1d4ed8' : '#475569',
                boxShadow: isLearnerMode ? '0 1px 3px rgba(15, 23, 42, 0.1)' : 'none',
              }}
            >
              Student
            </button>
          </div>
          <form onSubmit={handleSubmit} noValidate>
            <div className="ms-login-field-group">
              <label htmlFor="login-username" className="ms-login-label">
                {isLearnerMode ? 'Student ID' : 'Email or username'}
              </label>
              <div
                className={`ms-login-input-wrap ${fieldErrors.username ? shakeClassName : ''}`.trim()}
              >
                <Mail
                  className="ms-login-field-icon"
                  size={18}
                  strokeWidth={2}
                  aria-hidden="true"
                />
                <input
                  ref={usernameRef}
                  id="login-username"
                  name="username"
                  type="text"
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  required
                  aria-invalid={Boolean(fieldErrors.username)}
                  aria-describedby={fieldErrors.username ? 'login-username-error' : undefined}
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    if (fieldErrors.username) {
                      setFieldErrors((prev) => ({ ...prev, username: undefined }));
                    }
                  }}
                  placeholder={
                    isLearnerMode ? 'Enter your student username' : 'name@email.com or username'
                  }
                  className="ms-login-input"
                />
              </div>
              <InlineFieldError id="login-username-error" message={fieldErrors.username} />
            </div>

            <div className="ms-login-field-group">
              <div className="ms-login-label-row">
                <label htmlFor="login-password" className="ms-login-label">
                  {isLearnerMode ? 'PIN' : 'Password'}
                </label>
                {isStaffUiVisible && (
                  <button
                    type="button"
                    className="ms-login-inline-link"
                    onClick={() => onNavigate('forgot-password')}
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div
                className={`ms-login-input-wrap ${fieldErrors.password ? shakeClassName : ''}`.trim()}
              >
                <Lock
                  className="ms-login-field-icon"
                  size={18}
                  strokeWidth={2}
                  aria-hidden="true"
                />
                <input
                  ref={passwordRef}
                  id="login-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  inputMode={isLearnerMode ? 'numeric' : 'text'}
                  autoComplete="current-password"
                  required
                  aria-invalid={Boolean(fieldErrors.password)}
                  aria-describedby={fieldErrors.password ? 'login-password-error' : undefined}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (fieldErrors.password) {
                      setFieldErrors((prev) => ({ ...prev, password: undefined }));
                    }
                  }}
                  placeholder={isLearnerMode ? 'Enter your PIN' : 'Enter your password'}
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
                    <EyeOff size={20} strokeWidth={2} aria-hidden="true" />
                  ) : (
                    <Eye size={20} strokeWidth={2} aria-hidden="true" />
                  )}
                </button>
              </div>
              <InlineFieldError id="login-password-error" message={fieldErrors.password} />
            </div>

            {error && !showQrPanel && (
              <div role="alert" className={`ms-alert-error ${shakeClassName}`.trim()}>
                {error}
              </div>
            )}

            <MorphButton
              type="submit"
              state={isSubmitting && !showQrPanel ? 'loading' : 'idle'}
              idleLabel={isLearnerMode ? 'Start learning' : 'Sign in'}
              loadingLabel="Signing in…"
              className="ms-login-submit"
            />
          </form>

          <div className="ms-login-divider" aria-hidden="true">
            or
          </div>

          <button
            type="button"
            className="ms-oauth-btn"
            style={{ width: '100%', justifyContent: 'center', marginBottom: showQrPanel ? 12 : 10 }}
            aria-expanded={showQrPanel}
            onClick={() => {
              setShowQrPanel((prev) => !prev);
              setError(null);
            }}
          >
            <QrCode size={18} strokeWidth={2} aria-hidden="true" />
            <span>Sign in with QR Code</span>
          </button>

          {showQrPanel && (
            <form
              onSubmit={handleQrSubmit}
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
                padding: 14,
                borderRadius: 14,
                border: '1.5px solid #e2e8f0',
                background: '#f8fafc',
                marginBottom: 12,
              }}
            >
              <label htmlFor="login-qr-input" className="ms-login-label" style={{ margin: 0 }}>
                Teacher QR code or link
              </label>
              <input
                id="login-qr-input"
                type="text"
                autoCapitalize="none"
                autoCorrect="off"
                placeholder="Paste QR link or code"
                value={qrInput}
                onChange={(e) => setQrInput(e.target.value)}
                disabled={isSubmitting}
                className="ms-login-input"
                style={{ paddingLeft: 14 }}
              />
              {error && (
                <div role="alert" className={`ms-alert-error ${shakeClassName}`.trim()}>
                  {error}
                </div>
              )}
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="submit"
                  className="ms-login-submit"
                  disabled={isSubmitting}
                  style={{ flex: 1, marginTop: 0 }}
                >
                  {isSubmitting ? 'Signing in…' : 'Open Student Practice'}
                </button>
                <button
                  type="button"
                  className="ms-oauth-btn"
                  onClick={() => onNavigate('learner-login')}
                >
                  Camera
                </button>
              </div>
            </form>
          )}

          {isStaffUiVisible && (
            <>
              {(() => {
                const googleDisabled = providers !== null && !providers.google.configured;
                const appleDisabled = providers !== null && !providers.apple.configured;

                return (
                  <div className="ms-oauth-stack">
                    <button
                      type="button"
                      disabled={isSubmitting || googleDisabled}
                      className="ms-oauth-btn ms-oauth-btn--google"
                      onClick={() => void handleGoogleClick()}
                    >
                      <img
                        src="/assets/google-logo.webp"
                        alt=""
                        className="ms-oauth-logo"
                        aria-hidden="true"
                      />
                      <span>Continue with Google</span>
                    </button>

                    <button
                      type="button"
                      disabled={isSubmitting || appleDisabled}
                      className="ms-oauth-btn ms-oauth-btn--apple"
                      onClick={() => void handleAppleClick()}
                    >
                      <img
                        src="/assets/apple-logo.png"
                        alt=""
                        className="ms-oauth-logo ms-oauth-logo--apple-invert"
                        aria-hidden="true"
                      />
                      <span>Sign in with Apple</span>
                    </button>
                  </div>
                );
              })()}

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

      {activeLegalModal && (
        <LegalConsentModal doc={activeLegalModal} onClose={() => setActiveLegalModal(null)} />
      )}
    </AuthPanelLayout>
  );
}
