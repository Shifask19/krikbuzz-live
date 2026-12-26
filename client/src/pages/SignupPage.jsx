import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.jsx';

function getStrength(pw) {
  if (!pw) return { level: 0, label: '', cls: '' };
  if (pw.length < 6) return { level: 1, label: 'Weak', cls: 'weak' };
  const hasUpper = /[A-Z]/.test(pw);
  const hasNum   = /[0-9]/.test(pw);
  const hasSpec  = /[^A-Za-z0-9]/.test(pw);
  const score = [pw.length >= 8, hasUpper, hasNum, hasSpec].filter(Boolean).length;
  if (score <= 2) return { level: 2, label: 'Fair', cls: 'fair' };
  return { level: 3, label: 'Strong', cls: 'strong' };
}

export default function SignupPage() {
  const { signup } = useAuth();
  const nav = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [terms, setTerms] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const strength = getStrength(password);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (password.length < 6) { setError('Password must be at least 6 characters'); return; }
    if (password !== confirm) { setError('Passwords do not match'); return; }
    if (!terms) { setError('Please accept the terms to continue'); return; }
    setLoading(true);
    try {
      await signup(email, password, name);
      nav('/');
    } catch (err) {
      setError(err.data?.error || err.message || 'Sign up failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-brand-panel">
        <div className="auth-brand-logo">🏏 <span>KrikBuzz Live</span></div>
        <h2>Join millions of cricket fans.</h2>
        <p>Free forever. No credit card. Watch live matches with AI commentary from your first login.</p>
        <div className="auth-brand-features">
          <div className="auth-brand-feat"><span className="feat-icon">🏆</span> Leaderboard predictions</div>
          <div className="auth-brand-feat"><span className="feat-icon">🤖</span> Ask the match AI</div>
          <div className="auth-brand-feat"><span className="feat-icon">📱</span> Works offline (PWA)</div>
          <div className="auth-brand-feat"><span className="feat-icon">🔔</span> Wicket push notifications</div>
        </div>
      </div>
      <div className="auth-form-panel">
        <div className="auth-card">
          <h1>Create account</h1>
          <p className="auth-subtitle">It's free and takes 30 seconds</p>
          <form onSubmit={handleSubmit} noValidate>
            {error && (
              <div className="form-error" role="alert">
                <span>⚠️</span> {error}
              </div>
            )}
            <div className="auth-field">
              <label htmlFor="name">Your name</label>
              <input
                id="name" type="text" required autoComplete="name"
                value={name} onChange={(e) => setName(e.target.value)}
                placeholder="Virat Kohli"
                aria-required="true"
              />
            </div>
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
                  required autoComplete="new-password"
                  value={password} onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min 6 characters"
                  className="has-toggle"
                  aria-required="true"
                />
                <button type="button" className="pw-toggle" onClick={() => setShowPw(!showPw)} aria-label="Toggle password">
                  {showPw ? '🙈' : '👁️'}
                </button>
              </div>
              {password && (
                <div className="pw-strength" role="status" aria-label={`Password strength: ${strength.label}`}>
                  {[1,2,3].map((n) => (
                    <div key={n} className={`pw-bar ${n <= strength.level ? strength.cls : ''}`} />
                  ))}
                  <span className={`pw-label ${strength.cls}`}>{strength.label}</span>
                </div>
              )}
            </div>
            <div className="auth-field">
              <label htmlFor="confirm">Confirm password</label>
              <input
                id="confirm" type="password" required autoComplete="new-password"
                value={confirm} onChange={(e) => setConfirm(e.target.value)}
                placeholder="Same password again"
                aria-required="true"
              />
            </div>
            <div className="auth-row">
              <label className="auth-check">
                <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} />
                I agree to the terms of service
              </label>
            </div>
            <button
              type="submit"
              className="btn-primary full"
              disabled={loading || !name || !email || !password || !confirm || !terms}
              aria-busy={loading}
            >
              {loading ? 'Creating account…' : 'Create account →'}
            </button>
          </form>
          <hr className="auth-divider" />
          <p className="auth-alt">
            Already have an account? <Link to="/login" className="auth-link">Log in</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
