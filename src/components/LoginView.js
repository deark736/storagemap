
import React, { useState } from 'react';

function LoginView({ onLogin, setCurrentView }) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();

    if (isSubmitting) return;

    setError('');
    setIsSubmitting(true);

    try {
      await onLogin(identifier.trim(), password);
    } catch (error) {
      setError(error.message || 'Could not log in');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section className="auth-view">
      <div className="auth-card">
        <h1>Log In</h1>

        <p className="auth-description">
          Welcome back to StorageMap.
        </p>

        <form className="auth-form" onSubmit={handleSubmit}>
          {error && (
            <p className="auth-error" role="alert">
              {error}
            </p>
          )}

          <div className="auth-field">
            <label htmlFor="login-identifier">
              Username or email
            </label>

            <input
              id="login-identifier"
              name="identifier"
              type="text"
              autoComplete="username"
              value={identifier}
              onChange={event => setIdentifier(event.target.value)}
              maxLength={254}
              disabled={isSubmitting}
              required
            />
          </div>

          <div className="auth-field">
            <label htmlFor="login-password">
              Password
            </label>

            <input
              id="login-password"
              name="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={event => setPassword(event.target.value)}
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
            {isSubmitting ? 'Logging in...' : 'Log In'}
          </button>
        </form>

        <p className="auth-switch">
          Don't have an account?{' '}
          <button
            type="button"
            className="auth-link"
            onClick={() => setCurrentView('signup')}
            disabled={isSubmitting}
          >
            Sign up
          </button>
        </p>
      </div>
    </section>
  );
}

export default LoginView;
