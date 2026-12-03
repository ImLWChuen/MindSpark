import { useRef, useState, type FormEvent } from 'react';
import { profileService } from '@service/profile_service/index.js';
import { ApiClientError } from '@infra/error_handling/index.js';
import { AuthPanelLayout } from './AuthPanelLayout.js';

interface ResetPasswordScreenProps {
  token: string;
  onBackToSignIn: () => void;
}

export function ResetPasswordScreen({ token, onBackToSignIn }: ResetPasswordScreenProps) {
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{
    newPassword?: string;
    confirmPassword?: string;
  }>({});
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const newPasswordRef = useRef<HTMLInputElement>(null);
  const confirmPasswordRef = useRef<HTMLInputElement>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (isSubmitting) return;
    setError(null);

    const nextErrors: { newPassword?: string; confirmPassword?: string } = {};
    if (newPassword.length < 6) {
      nextErrors.newPassword = 'Password must be at least 6 characters.';
    }
    if (newPassword !== confirmPassword) {
      nextErrors.confirmPassword = 'Passwords don’t match';
    }
    setFieldErrors(nextErrors);

    if (nextErrors.newPassword) {
      newPasswordRef.current?.focus();
      return;
    }
    if (nextErrors.confirmPassword) {
      confirmPasswordRef.current?.focus();
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await profileService.resetPassword(token, newPassword);
      setSuccessMsg(res.message);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError('This reset link is invalid or has expired.');
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AuthPanelLayout sectionLabel="Reset password">
      <h1 className="ms-login-heading">Set a new password</h1>
      <p className="ms-login-subtitle">Choose a new password for your MindSpark account.</p>

      {successMsg ? (
        <div>
          <div role="status" className="ms-alert-success">
            {successMsg}
          </div>
          <button type="button" className="ms-login-submit" onClick={onBackToSignIn}>
            Return to sign in
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate>
          <div className="ms-login-field-group">
            <div className="ms-login-label-row">
              <label htmlFor="reset-new-password" className="ms-login-label">
                New password
              </label>
              <span
                id="reset-password-hint"
                style={{ fontSize: '0.8125rem', color: 'var(--ink-muted)' }}
              >
                At least 6 characters
              </span>
            </div>
            <input
              ref={newPasswordRef}
              id="reset-new-password"
              type="password"
              autoComplete="new-password"
              required
              minLength={6}
              aria-invalid={Boolean(fieldErrors.newPassword)}
              aria-describedby={
                fieldErrors.newPassword
                  ? 'reset-new-password-error reset-password-hint'
                  : 'reset-password-hint'
              }
              value={newPassword}
              onChange={(e) => {
                setNewPassword(e.target.value);
                if (fieldErrors.newPassword) {
                  setFieldErrors((prev) => ({ ...prev, newPassword: undefined }));
                }
              }}
              placeholder="Minimum 6 characters"
              className="ms-login-input"
              style={{ paddingLeft: '14px' }}
            />
            {fieldErrors.newPassword && (
              <p id="reset-new-password-error" className="ms-field-error">
                {fieldErrors.newPassword}
              </p>
            )}
          </div>

          <div className="ms-login-field-group">
            <label htmlFor="reset-confirm-password" className="ms-login-label">
              Confirm new password
            </label>
            <input
              ref={confirmPasswordRef}
              id="reset-confirm-password"
              type="password"
              autoComplete="new-password"
              required
              minLength={6}
              aria-invalid={Boolean(fieldErrors.confirmPassword)}
              aria-describedby={
                fieldErrors.confirmPassword ? 'reset-confirm-password-error' : undefined
              }
              value={confirmPassword}
              onChange={(e) => {
                setConfirmPassword(e.target.value);
                if (fieldErrors.confirmPassword) {
                  setFieldErrors((prev) => ({ ...prev, confirmPassword: undefined }));
                }
              }}
              placeholder="Re-enter your new password"
              className="ms-login-input"
              style={{ paddingLeft: '14px' }}
            />
            {fieldErrors.confirmPassword && (
              <p id="reset-confirm-password-error" className="ms-field-error">
                {fieldErrors.confirmPassword}
              </p>
            )}
          </div>

          {error && (
            <div role="alert" className="ms-alert-error">
              {error}
            </div>
          )}

          <button type="submit" disabled={isSubmitting} className="ms-login-submit">
            {isSubmitting ? 'Updating password…' : 'Update password'}
          </button>

          <p className="ms-login-register-row">
            <button type="button" className="ms-login-inline-link" onClick={onBackToSignIn}>
              Back to sign in
            </button>
          </p>
        </form>
      )}
    </AuthPanelLayout>
  );
}
