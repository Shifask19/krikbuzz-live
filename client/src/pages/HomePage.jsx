import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.jsx';
import { api } from '../services/api.js';

const FEATURES = [
  { icon: '⚡', title: 'Ball-by-Ball Live', desc: 'Every delivery pushed to every fan in under 1 second via WebSocket.' },
  { icon: '🤖', title: 'AI Commentary', desc: 'Gemini generates one punchy line per ball — grounded in real data, never invented.' },
  { icon: '🔮', title: 'Predict & Win', desc: 'Predict runs per over before the ball is bowled. Locked the moment it starts.' },
  { icon: '💬', title: 'Fan Chat', desc: 'Live chat per match with rate limiting and AI abuse moderation.' },
];

const STEPS = [
  { n: '1', title: 'Create your account', desc: 'Sign up in seconds with just email and name.' },
  { n: '2', title: 'Join a live match', desc: 'Pick any live match and watch the score update in real time.' },
  { n: '3', title: 'Predict, chat & ask', desc: 'Make predictions, chat with fans, and ask the AI anything about the match.' },
];

function LandingPage() {
  const navigate = useNavigate();
  return (
    <div className="landing">
      {/* Hero */}
      <section className="hero-section">
        <div className="hero-content">
          <div className="hero-eyebrow">
            <span className="dot" />
            Live right now
          </div>
          <h1 className="hero-title">
            Cricket. Live.<br />
            <span className="accent">AI-Powered.</span>
          </h1>
          <p className="hero-sub">
            Real-time scores, ball-by-ball commentary, over predictions and fan chat —
            all in one place, updating under a second for every fan.
          </p>
          <div className="hero-actions">
            <button className="btn-primary large" onClick={() => navigate('/signup')}>
              🏏 Get Started Free
            </button>
            <button className="btn-outline large" onClick={() => navigate('/login')}>
              Watch Live Demo →
            </button>
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="features-section">
        <h2>Everything a cricket fan needs</h2>
        <div className="features-grid">
          {FEATURES.map((f) => (
            <div key={f.title} className="feature-card">
              <div className="feature-icon">{f.icon}</div>
              <h3>{f.title}</h3>
              <p>{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Steps */}
      <section className="steps-section">
        <div className="steps-inner">
          <h2>Up and running in 60 seconds</h2>
          <div className="steps-grid">
            {STEPS.map((s) => (
              <div key={s.n} className="step">
                <div className="step-num">{s.n}</div>
                <h3>{s.title}</h3>
                <p>{s.desc}</p>
              </div>
            ))}
          </div>
          <div style={{ textAlign: 'center', marginTop: '40px' }}>
            <button className="btn-primary large" onClick={() => navigate('/signup')}>
              Create free account →
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

function MatchListPage() {
  const { user } = useAuth();
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api.matches()
      .then((d) => setMatches(d.matches || []))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="home-page">
      <div className="home-header">
        <h1>Welcome back, <span>{user?.name?.split(' ')[0]}</span> 👋</h1>
        <p>Pick a live match and jump in.</p>
      </div>

      {loading && (
        <div className="loading-state">
          <div className="spinner" />
          <p>Loading matches…</p>
        </div>
      )}
      {error && (
        <div className="error-state">
          <p>⚠️ {error}</p>
          <button className="btn-primary" onClick={() => window.location.reload()}>Retry</button>
        </div>
      )}
      {!loading && !error && (
        <section className="matches-section" aria-labelledby="matches-heading">
          <h2 id="matches-heading">Matches</h2>
          {matches.length === 0 ? (
            <div className="empty-state">
              <p>No matches yet.</p>
              <Link to="/match/demo" className="btn-primary">Watch Demo Match</Link>
            </div>
          ) : (
            <div className="match-cards">
              {matches.map((m) => (
                <Link key={m.id} to={`/match/${m.id}`} className="match-card" aria-label={`${m.title} – ${m.status}`}>
                  <div className="match-card-status">
                    <span className={`status-badge ${m.status}`}>{m.status}</span>
                  </div>
                  <div className="match-card-info">
                    <div className="mc-title">{m.title}</div>
                    <div className="mc-teams">{m.team_home} vs {m.team_away}</div>
                  </div>
                  <div className="match-card-arrow">›</div>
                </Link>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

export default function HomePage() {
  const { user } = useAuth();
  return user ? <MatchListPage /> : <LandingPage />;
}
