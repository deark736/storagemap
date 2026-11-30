
import React, { useState } from 'react';

function SignupView({ onSignup, setCurrentView }) {
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();

    if (isSubmitting) return;

    setError('');

    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    setIsSubmitting(true);

    try {
      await onSignup(username.trim(), email.trim(), password);
    } catch (error) {
      setError(error.message || 'Could not create account');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section className="auth-view">
      <div className="auth-card">
        <h1>Sign Up</h1>

        <p className="auth-description">
          Create your StorageMap account to get organized.
        </p>

        <form className="auth-form" onSubmit={handleSubmit}>
          {error && (
            <p className="auth-error" role="alert">
              {error}
            </p>
          )}

          <div className="auth-field">
            <label htmlFor="signup-username">
              Username
            </label>

            <input
              id="signup-username"
              name="username"
              type="text"
              autoComplete="username"
              value={username}
              onChange={event => setUsername(event.target.value)}
              minLength={3}
              maxLength={50}
              pattern="[a-zA-Z0-9_]{3,50}"
              aria-describedby="signup-username-hint"
              disabled={isSubmitting}
              required
            />

            <small id="signup-username-hint" className="auth-hint">
              3–50 letters, numbers, or underscores.
            </small>
          </div>

          <div className="auth-field">
            <label htmlFor="signup-email">
              Email
            </label>

            <input
              id="signup-email"
              name="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={event => setEmail(event.target.value)}
              maxLength={254}
              disabled={isSubmitting}
              required
            />
          </div>

          <div className="auth-field">
            <label htmlFor="signup-password">
              Password
            </label>

            <input
              id="signup-password"
              name="password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={event => setPassword(event.target.value)}
              minLength={15}
              maxLength={128}
              aria-describedby="signup-password-hint"
              disabled={isSubmitting}
              required
            />

            <small id="signup-password-hint" className="auth-hint">
              Use 15–128 characters.
            </small>
          </div>

          <div className="auth-field">
            <label htmlFor="signup-confirm-password">
              Confirm password
            </label>

            <input
              id="signup-confirm-password"
              name="confirmPassword"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={event => setConfirmPassword(event.target.value)}
              maxLength={128}
              disabled={isSubmitting}
              required
            />
          </div>

          <button
            type="submit"
            className="public-button public-button-primary auth-submit"
            disabled={isSubmitting}
          >
            {isSubmitting ? 'Creating account...' : 'Sign Up'}
          </button>
        </form>

        <p className="auth-switch">
          Already have an account?{' '}
          <button
            type="button"
            className="auth-link"
            onClick={() => setCurrentView('login')}
            disabled={isSubmitting}
          >
            Log in
          </button>
        </p>
      </div>
    </section>
  );
}

export default SignupView;
