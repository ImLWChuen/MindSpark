import { useState, type FormEvent } from 'react';
import type { User } from '@shared/models/user.model.js';
import { profileService } from '@service/profile_service/index.js';
import { ApiClientError } from '@infra/error_handling/index.js';
import { AuthSplitLayout } from './AuthSplitLayout.js';

interface LoginScreenProps {
  onLoginSuccess: (user: User) => void;
  permissionNotice?: string | null;
}

export function LoginScreen({ onLoginSuccess, permissionNotice }: LoginScreenProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (isSubmitting) return;
    setError(null);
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

  return (
    <AuthSplitLayout variant="login">
      <h1 className="ms-auth-heading">Sign in to MindSpark</h1>
      <p className="ms-auth-subtitle">Educators and administrators at PPDK USM sign in here.</p>

      {permissionNotice && (
        <div className="ms-alert-error" role="alert">
          {permissionNotice}
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate={false}>
        <div className="ms-field-group">
          <label htmlFor="login-username" className="ms-label">
            Username
          </label>
          <input
            id="login-username"
            name="username"
            type="text"
            autoComplete="username"
            required
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="e.g. cikgu_amina"
            className="ms-input"
          />
        </div>

        <div className="ms-field-group">
          <label htmlFor="login-password" className="ms-label">
            Password
          </label>
          <div className="ms-password-wrap">
            <input
              id="login-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              className="ms-input ms-password-input"
            />
            <button
              type="button"
              className="ms-password-toggle"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              aria-pressed={showPassword}
              onClick={() => setShowPassword((prev) => !prev)}
            >
              {showPassword ? 'Hide' : 'Show'}
            </button>
          </div>
        </div>

        {error && (
          <div role="alert" className="ms-alert-error">
            {error}
          </div>
        )}

        <button type="submit" disabled={isSubmitting} className="btn btn-primary btn-full">
          {isSubmitting ? 'Signing in…' : 'Sign in'}
        </button>
      </form>

      <p className="ms-auth-footer">Need an account? Contact your centre administrator.</p>
    </AuthSplitLayout>
  );
}
