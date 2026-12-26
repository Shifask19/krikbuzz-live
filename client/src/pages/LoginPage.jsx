import { useState } from 'react';
import { useNavigate, Link, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.jsx';

export default function LoginPage() {
  const { login } = useAuth();
  const nav = useNavigate();
  const location = useLocation();
  const from = location.state?.from?.pathname || '/';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(email, password);
      nav(from, { replace: true });
    } catch (err) {
      setError(err.data?.error || err.message || 'Login failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-brand-panel">
        <div className="auth-brand-logo">🏏 <span>KrikBuzz Live</span></div>
        <h2>The home of live cricket.</h2>
        <p>Real-time scores, AI commentary, over predictions and fan chat — all in one place.</p>
        <div className="auth-brand-features">
          <div className="auth-brand-feat"><span className="feat-icon">⚡</span> Ball-by-ball under 1 second</div>
          <div className="auth-brand-feat"><span className="feat-icon">🤖</span> AI commentary per delivery</div>
          <div className="auth-brand-feat"><span className="feat-icon">🔮</span> Predict next-over runs</div>
          <div className="auth-brand-feat"><span className="feat-icon">💬</span> Live fan chat</div>
        </div>
      </div>
      <div className="auth-form-panel">
        <div className="auth-card">
          <h1>Welcome back</h1>
          <p className="auth-subtitle">Log in to your KrikBuzz account</p>
          <form onSubmit={handleSubmit} noValidate>
            {error && (
              <div className="form-error" role="alert">
                <span>⚠️</span> {error}
              </div>
            )}
            <div className="auth-field">
              <label htmlFor="email">Email address</label>
              <input
                id="email" type="email" required autoComplete="email"
                value={email} onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                aria-required="true"
              />
            </div>
            <div className="auth-field">
              <label htmlFor="password">Password</label>
              <div className="auth-input-wrap">
                <input
                  id="password"
                  type={showPw ? 'text' : 'password'}
                  required autoComplete="current-password"
                  value={password} onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="has-toggle"
                  aria-required="true"
                />
                <button type="button" className="pw-toggle" onClick={() => setShowPw(!showPw)} aria-label={showPw ? 'Hide password' : 'Show password'}>
                  {showPw ? '🙈' : '👁️'}
                </button>
              </div>
            </div>
            <button
              type="submit"
              className="btn-primary full"
              disabled={loading || !email || !password}
              aria-busy={loading}
              style={{ marginTop: '20px' }}
            >
              {loading ? 'Logging in…' : 'Log in →'}
            </button>
          </form>
          <hr className="auth-divider" />
          <p className="auth-alt">
            Don't have an account? <Link to="/signup" className="auth-link">Sign up free</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
