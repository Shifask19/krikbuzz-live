import { useState } from 'react';
import { useAuth } from '../hooks/useAuth.jsx';

const BUCKETS = [
  { id: '0-5',   label: '0–5', sub: 'Quiet over' },
  { id: '6-10',  label: '6–10', sub: 'Decent over' },
  { id: '11+',   label: '11+', sub: 'Big over' },
];

export default function Predictions({ scoreboard, submitPrediction, refreshLeaderboard }) {
  const { user } = useAuth();
  const [selected, setSelected] = useState(null);
  const [status, setStatus] = useState(null); // 'loading' | 'success' | 'error'
  const [msg, setMsg] = useState('');

  if (!scoreboard) return null;

  const innings = scoreboard.innings || 1;
  const [ovStr] = scoreboard.overs.split('.');
  const nextOver = parseInt(ovStr, 10);

  async function handleSubmit() {
    if (!selected) return;
    setStatus('loading');
    try {
      await submitPrediction(innings, nextOver, selected);
      setMsg(`Locked: ${selected} runs in over ${nextOver + 1}`);
      setStatus('success');
      refreshLeaderboard();
    } catch (e) {
      setMsg(e.data?.error || e.message);
      setStatus('error');
    }
  }

  if (!user) {
    return (
      <div className="predictions card">
        <h3>🔮 Predict Next Over</h3>
        <p className="muted">Log in to predict and earn points on the leaderboard!</p>
      </div>
    );
  }

  if (status === 'success') {
    return (
      <div className="predictions card">
        <h3>🔮 Predict Over {nextOver + 1}</h3>
        <div className="pred-success-anim">
          <div className="tick">✅</div>
          <p style={{ marginTop: 12, fontWeight: 700, color: 'var(--green)' }}>{msg}</p>
          <p className="muted" style={{ marginTop: 6 }}>Result after the over ends</p>
        </div>
      </div>
    );
  }

  return (
    <div className="predictions card" role="form" aria-label="Predict next over runs">
      <h3>🔮 Predict Over {nextOver + 1}</h3>
      <div className="predict-over-label">How many runs in over <span>{nextOver + 1}</span>?</div>
      <div className="bucket-row" role="radiogroup" aria-label="Run buckets">
        {BUCKETS.map((b) => (
          <button
            key={b.id}
            role="radio"
            aria-checked={selected === b.id}
            className={`bucket-btn${selected === b.id ? ' selected' : ''}`}
            onClick={() => { setSelected(b.id); setStatus(null); setMsg(''); }}
          >
            {b.label}
            <span className="sub">{b.sub}</span>
          </button>
        ))}
      </div>
      <button
        className="btn-primary full"
        onClick={handleSubmit}
        disabled={!selected || status === 'loading'}
        aria-busy={status === 'loading'}
      >
        {status === 'loading' ? 'Locking prediction…' : 'Lock Prediction'}
      </button>
      {status === 'error' && msg && (
        <div className="pred-msg error" role="alert">{msg}</div>
      )}
    </div>
  );
}
