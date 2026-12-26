export default function Scoreboard({ match, scoreboard, connected, target }) {
  if (!match) return null;
  const sb = scoreboard || { runs: 0, wickets: 0, overs: '0.0', runRate: 0, innings: 1 };
  const teamBatting = sb.innings === 1 ? match.team_home : match.team_away;
  const teamBowling = sb.innings === 1 ? match.team_away : match.team_home;

  const rrr = target && sb.innings === 2
    ? (() => {
        const [ov, bl] = sb.overs.split('.').map(Number);
        const ballsDone = ov * 6 + bl;
        const ballsLeft = 120 - ballsDone;
        const runsNeeded = target - sb.runs;
        return ballsLeft > 0 ? ((runsNeeded / ballsLeft) * 6).toFixed(2) : '--';
      })()
    : null;

  const pct = target && sb.innings === 2
    ? Math.min(100, Math.round((sb.runs / target) * 100))
    : null;

  const ballsDone = (() => {
    const [ov, bl] = sb.overs.split('.').map(Number);
    return ov * 6 + bl;
  })();

  return (
    <div className="scoreboard" role="region" aria-label="Live Scoreboard">
      <div className="sb-header">
        <span className="sb-title">{match.title}</span>
        <span className={`sb-status ${match.status}`}>{match.status.toUpperCase()}</span>
        <span className={`sb-live-dot ${connected ? '' : 'offline'}`} aria-label={connected ? 'Connected live' : 'Reconnecting'}>
          <span className="dot" />
          {connected ? 'LIVE' : 'Reconnecting…'}
        </span>
      </div>

      <div className="sb-main">
        <div className="sb-score-block">
          <div className="sb-score" aria-label={`Score: ${sb.runs} for ${sb.wickets}`}>
            <span className="sb-runs-num">{sb.runs}</span>
            <span className="sb-wkts">/{sb.wickets}</span>
          </div>
          <div className="sb-chips">
            <div className="sb-chip">Overs <span>{sb.overs}</span></div>
            <div className="sb-chip">CRR <span>{sb.runRate}</span></div>
            {rrr && <div className="sb-chip rrr">RRR <span>{rrr}</span></div>}
          </div>
        </div>
        <div className="sb-teams">
          <span className="sb-team-batting">{teamBatting}</span>
          <span className="sb-vs">bat vs</span>
          <span className="sb-team-bowling">{teamBowling}</span>
        </div>
      </div>

      {target && sb.innings === 2 && (
        <div className="sb-target-bar">
          <div className="sb-target-label">
            <span className="need">Need {Math.max(0, target - sb.runs)} off {120 - ballsDone} balls</span>
            <span className="balls">Target: {target}</span>
          </div>
          <div className="sb-progress-track">
            <div className="sb-progress-fill" style={{ width: `${pct}%` }} />
          </div>
        </div>
      )}
    </div>
  );
}
