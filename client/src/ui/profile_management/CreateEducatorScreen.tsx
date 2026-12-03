import { useState, type FormEvent } from 'react';
import type { User } from '@shared/models/user.model.js';
import { educatorFormSchema, profileService } from '@service/profile_service/index.js';
import { ApiClientError } from '@infra/error_handling/index.js';
import { AuthSplitLayout } from './AuthSplitLayout.js';

interface CreateEducatorScreenProps {
  onDone: () => void;
  onEducatorCreated?: (educator: User) => void;
}

export function CreateEducatorScreen({ onDone, onEducatorCreated }: CreateEducatorScreenProps) {
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdEducator, setCreatedEducator] = useState<User | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (isSubmitting) return;
    setError(null);

    const parsed = educatorFormSchema.safeParse({
      username: username.trim(),
      email: email.trim(),
      fullName: fullName.trim(),
      password,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please check the form fields.');
      return;
    }

    setIsSubmitting(true);
    try {
      const created = await profileService.createEducator(parsed.data);
      setCreatedEducator(created);
      setUsername('');
      setEmail('');
      setFullName('');
      setPassword('');
      onEducatorCreated?.(created);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError('Unable to create educator account. Please try again.');
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AuthSplitLayout variant="register">
      <div style={{ marginBottom: '16px' }}>
        <button type="button" className="ms-link-btn" onClick={onDone}>
          ← Back to Admin &amp; Permissions
        </button>
      </div>

      <h1 className="ms-auth-heading">Create educator account</h1>
      <p className="ms-auth-subtitle">
        Provision an educator account for PPDK USM. Learners use educator-selected profiles and do
        not have logins.
      </p>

      {createdEducator ? (
        <div>
          <div role="status" className="ms-alert-success">
            Educator account created for <strong>{createdEducator.fullName}</strong> (
            {createdEducator.username}).
          </div>
          <div style={{ display: 'grid', gap: '12px' }}>
            <button type="button" className="btn btn-primary btn-full" onClick={onDone}>
              Return to Admin &amp; Permissions
            </button>
            <button type="button" className="btn btn-full" onClick={() => setCreatedEducator(null)}>
              Create another educator account
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit}>
          <div className="ms-field-group">
            <label htmlFor="reg-fullname" className="ms-label">
              Full name
            </label>
            <input
              id="reg-fullname"
              name="fullName"
              type="text"
              autoComplete="name"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Cikgu Hana"
              className="ms-input"
            />
          </div>

          <div className="ms-field-group">
            <label htmlFor="reg-username" className="ms-label">
              Username
            </label>
            <input
              id="reg-username"
              name="username"
              type="text"
              autoComplete="username"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g. cikgu_hana"
              className="ms-input"
            />
          </div>

          <div className="ms-field-group">
            <label htmlFor="reg-email" className="ms-label">
              Email
            </label>
            <input
              id="reg-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="e.g. hana@ppdk.usm.my"
              className="ms-input"
            />
          </div>

          <div className="ms-field-group">
            <label htmlFor="reg-password" className="ms-label">
              Initial password
            </label>
            <div className="ms-password-wrap">
              <input
                id="reg-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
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
            {isSubmitting ? 'Creating account…' : 'Create educator account'}
          </button>
        </form>
      )}
    </AuthSplitLayout>
  );
}
