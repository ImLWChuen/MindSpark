import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { User } from '@shared/models/user.model.js';
import type {
  OAuthConsentRequiredResponse,
  OAuthLinkRequiredResponse,
  OAuthProvidersConfig,
} from '@shared/types/auth.types.js';
import {
  educatorFormSchema,
  profileService,
  type OAuthOutcome,
} from '@service/profile_service/index.js';
import { ApiClientError } from '@infra/error_handling/index.js';
import { AuthPanelLayout } from './AuthPanelLayout.js';
import { LegalConsentModal } from './LegalConsentModal.js';
import { startAppleProviderFlow, startGoogleProviderFlow } from './oauthClient.js';

export const REGISTER_HERO_PHOTO_SRC = '/assets/educator-register-session.jpg';

interface RegisterEducatorScreenProps {
  onBackToSignIn: () => void;
  onLoginSuccess: (user: User) => void;
}

interface RegisterFieldErrors {
  fullName?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
  legal?: string;
}

function EyeIcon({ visible }: { visible: boolean }) {
  return visible ? (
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
  );
}

export function RegisterEducatorScreen({
  onBackToSignIn,
  onLoginSuccess,
}: RegisterEducatorScreenProps) {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [agreedToLegal, setAgreedToLegal] = useState(false);
  const [activeLegalModal, setActiveLegalModal] = useState<'terms' | 'privacy' | null>(null);
  const [providers, setProviders] = useState<OAuthProvidersConfig | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<RegisterFieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [pendingMessage, setPendingMessage] = useState<string | null>(null);
  const [linkChallenge, setLinkChallenge] = useState<OAuthLinkRequiredResponse | null>(null);
  const [linkPassword, setLinkPassword] = useState('');
  const [consentChallenge, setConsentChallenge] = useState<OAuthConsentRequiredResponse | null>(
    null,
  );
  const [oauthConsentChecked, setOauthConsentChecked] = useState(false);

  const fullNameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const confirmPasswordRef = useRef<HTMLInputElement>(null);
  const legalCheckboxRef = useRef<HTMLInputElement>(null);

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
      setPendingMessage(res.message);
      return;
    }
    if (res.outcome === 'CONSENT_REQUIRED') {
      setOauthConsentChecked(false);
      setConsentChallenge(res.data);
      return;
    }
    setLinkChallenge(res.data);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (isSubmitting) return;
    setError(null);

    const nextErrors: RegisterFieldErrors = {};
    const parsed = educatorFormSchema.safeParse({
      fullName: fullName.trim(),
      email: email.trim(),
      password,
    });

    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof RegisterFieldErrors;
        if (key && !nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
      }
    }

    if (password !== confirmPassword) {
      nextErrors.confirmPassword = 'Passwords don’t match';
    }

    if (!agreedToLegal) {
      nextErrors.legal = 'You must agree to the Terms of Service & Privacy Policy.';
    }

    setFieldErrors(nextErrors);

    if (nextErrors.fullName) {
      fullNameRef.current?.focus();
      return;
    }
    if (nextErrors.email) {
      emailRef.current?.focus();
      return;
    }
    if (nextErrors.password) {
      passwordRef.current?.focus();
      return;
    }
    if (nextErrors.confirmPassword) {
      confirmPasswordRef.current?.focus();
      return;
    }
    if (nextErrors.legal) {
      legalCheckboxRef.current?.focus();
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await profileService.registerEducator({
        ...parsed.data!,
        termsAccepted: true,
        privacyAccepted: true,
      });
      setPendingMessage(res.message);
      setFullName('');
      setEmail('');
      setPassword('');
      setConfirmPassword('');
      setAgreedToLegal(false);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError('Unable to submit registration right now.');
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleProviderClick(provider: 'google' | 'apple') {
    if (isSubmitting) return;
    setError(null);
    setIsSubmitting(true);
    try {
      const consent = agreedToLegal ? { termsAccepted: true, privacyAccepted: true } : undefined;
      const outcome =
        provider === 'google'
          ? await startGoogleProviderFlow(providers, consent)
          : await startAppleProviderFlow(providers, consent);
      applyOAuthOutcome(outcome);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : `${provider === 'google' ? 'Google' : 'Apple'} sign-in failed.`,
      );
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
      setPendingMessage(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete registration.');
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
    <AuthPanelLayout
      sectionLabel="Create an account"
      mediaPosition="right"
      photoSrc={REGISTER_HERO_PHOTO_SRC}
    >
      <h1 className="ms-login-heading">Create an account</h1>
      <p className="ms-login-subtitle">
        Educator accounts require administrator approval before accessing learner profiles.
      </p>

      {pendingMessage ? (
        <div>
          <div role="status" className="ms-alert-success">
            {pendingMessage}
          </div>
          <button type="button" className="ms-login-submit" onClick={onBackToSignIn}>
            Return to sign in
          </button>
        </div>
      ) : consentChallenge ? (
        <form onSubmit={handleCompleteOAuthConsent}>
          <div className="ms-alert-success" role="status">
            {consentChallenge.message}
          </div>
          <div className="ms-checkbox-row">
            <input
              id="reg-oauth-consent"
              type="checkbox"
              className="ms-checkbox-input"
              checked={oauthConsentChecked}
              onChange={(e) => setOauthConsentChecked(e.target.checked)}
            />
            <label htmlFor="reg-oauth-consent">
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
        </form>
      ) : linkChallenge ? (
        <form onSubmit={handleLinkAccount}>
          <div className="ms-alert-success" role="status">
            {linkChallenge.message}
          </div>
          <div className="ms-login-field-group">
            <label htmlFor="reg-link-password" className="ms-login-label">
              MindSpark password for {linkChallenge.email}
            </label>
            <input
              id="reg-link-password"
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
          <form onSubmit={handleSubmit} noValidate>
            <div className="ms-login-field-group">
              <label htmlFor="pub-reg-fullname" className="ms-login-label">
                Full name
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
                  ref={fullNameRef}
                  id="pub-reg-fullname"
                  type="text"
                  autoComplete="name"
                  required
                  aria-invalid={Boolean(fieldErrors.fullName)}
                  aria-describedby={fieldErrors.fullName ? 'pub-reg-fullname-error' : undefined}
                  value={fullName}
                  onChange={(e) => {
                    setFullName(e.target.value);
                    if (fieldErrors.fullName) {
                      setFieldErrors((prev) => ({ ...prev, fullName: undefined }));
                    }
                  }}
                  placeholder="Enter your full name"
                  className="ms-login-input"
                />
              </div>
              {fieldErrors.fullName && (
                <p id="pub-reg-fullname-error" className="ms-field-error">
                  {fieldErrors.fullName}
                </p>
              )}
            </div>

            <div className="ms-login-field-group">
              <label htmlFor="pub-reg-email" className="ms-login-label">
                Email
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
                  <rect x="2" y="4" width="20" height="16" rx="2" />
                  <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                </svg>
                <input
                  ref={emailRef}
                  id="pub-reg-email"
                  type="email"
                  autoComplete="email"
                  required
                  aria-invalid={Boolean(fieldErrors.email)}
                  aria-describedby={fieldErrors.email ? 'pub-reg-email-error' : undefined}
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (fieldErrors.email) {
                      setFieldErrors((prev) => ({ ...prev, email: undefined }));
                    }
                  }}
                  placeholder="Enter your email"
                  className="ms-login-input"
                />
              </div>
              {fieldErrors.email && (
                <p id="pub-reg-email-error" className="ms-field-error">
                  {fieldErrors.email}
                </p>
              )}
            </div>

            <div className="ms-login-field-group">
              <div className="ms-login-label-row">
                <label htmlFor="pub-reg-password" className="ms-login-label">
                  Password
                </label>
                <span
                  id="pub-reg-password-hint"
                  style={{ fontSize: '0.8125rem', color: 'var(--ink-muted)' }}
                >
                  At least 6 characters
                </span>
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
                  ref={passwordRef}
                  id="pub-reg-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  minLength={6}
                  aria-invalid={Boolean(fieldErrors.password)}
                  aria-describedby={
                    fieldErrors.password
                      ? 'pub-reg-password-error pub-reg-password-hint'
                      : 'pub-reg-password-hint'
                  }
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (fieldErrors.password) {
                      setFieldErrors((prev) => ({ ...prev, password: undefined }));
                    }
                  }}
                  placeholder="Enter a password"
                  className="ms-login-input ms-login-password-input"
                />
                <button
                  type="button"
                  className="ms-login-password-toggle"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((prev) => !prev)}
                >
                  <EyeIcon visible={showPassword} />
                </button>
              </div>
              {fieldErrors.password && (
                <p id="pub-reg-password-error" className="ms-field-error">
                  {fieldErrors.password}
                </p>
              )}
            </div>

            <div className="ms-login-field-group">
              <label htmlFor="pub-reg-confirm-password" className="ms-login-label">
                Confirm password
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
                  <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                  <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </svg>
                <input
                  ref={confirmPasswordRef}
                  id="pub-reg-confirm-password"
                  type={showConfirmPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  minLength={6}
                  aria-invalid={Boolean(fieldErrors.confirmPassword)}
                  aria-describedby={
                    fieldErrors.confirmPassword ? 'pub-reg-confirm-password-error' : undefined
                  }
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    if (fieldErrors.confirmPassword) {
                      setFieldErrors((prev) => ({ ...prev, confirmPassword: undefined }));
                    }
                  }}
                  placeholder="Re-enter your password"
                  className="ms-login-input ms-login-password-input"
                />
                <button
                  type="button"
                  className="ms-login-password-toggle"
                  aria-label={
                    showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'
                  }
                  aria-pressed={showConfirmPassword}
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                >
                  <EyeIcon visible={showConfirmPassword} />
                </button>
              </div>
              {fieldErrors.confirmPassword && (
                <p id="pub-reg-confirm-password-error" className="ms-field-error">
                  {fieldErrors.confirmPassword}
                </p>
              )}
            </div>

            <div className="ms-checkbox-row">
              <input
                ref={legalCheckboxRef}
                id="reg-agree-legal"
                type="checkbox"
                className="ms-checkbox-input"
                aria-invalid={Boolean(fieldErrors.legal)}
                aria-describedby={fieldErrors.legal ? 'reg-legal-error' : undefined}
                checked={agreedToLegal}
                onChange={(e) => {
                  setAgreedToLegal(e.target.checked);
                  if (fieldErrors.legal) {
                    setFieldErrors((prev) => ({ ...prev, legal: undefined }));
                  }
                }}
              />
              <label htmlFor="reg-agree-legal">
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
            {fieldErrors.legal && (
              <p id="reg-legal-error" className="ms-field-error">
                {fieldErrors.legal}
              </p>
            )}

            {error && (
              <div role="alert" className="ms-alert-error" style={{ marginTop: '16px' }}>
                {error}
              </div>
            )}

            <button type="submit" disabled={isSubmitting} className="ms-login-submit">
              {isSubmitting ? 'Submitting request…' : 'Request educator account'}
            </button>
          </form>

          <div className="ms-login-divider" aria-hidden="true">
            or
          </div>

          {(() => {
            const googleDisabled = providers !== null && !providers.google.configured;
            const appleDisabled = providers !== null && !providers.apple.configured;
            const unconfiguredProviders = [
              googleDisabled ? 'Google' : null,
              appleDisabled ? 'Apple' : null,
            ].filter(Boolean);

            return (
              <>
                <div className="ms-oauth-stack">
                  <button
                    type="button"
                    disabled={isSubmitting || googleDisabled}
                    aria-describedby={googleDisabled ? 'reg-oauth-notice' : undefined}
                    className="ms-oauth-btn ms-oauth-btn--google"
                    onClick={() => void handleProviderClick('google')}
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
                    disabled={isSubmitting || appleDisabled}
                    aria-describedby={appleDisabled ? 'reg-oauth-notice' : undefined}
                    className="ms-oauth-btn ms-oauth-btn--apple"
                    onClick={() => void handleProviderClick('apple')}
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
                    <span>Sign in with Apple</span>
                  </button>
                </div>

                {unconfiguredProviders.length > 0 && (
                  <p id="reg-oauth-notice" className="ms-oauth-notice">
                    {unconfiguredProviders.join(' and ')} sign-in is not configured in this
                    environment yet. Complete the educator registration form above instead.
                  </p>
                )}
              </>
            );
          })()}

          <p className="ms-login-register-row">
            Already have an account?{' '}
            <button type="button" className="ms-login-inline-link" onClick={onBackToSignIn}>
              Sign in
            </button>
          </p>
        </>
      )}

      {activeLegalModal && (
        <LegalConsentModal doc={activeLegalModal} onClose={() => setActiveLegalModal(null)} />
      )}
    </AuthPanelLayout>
  );
}
