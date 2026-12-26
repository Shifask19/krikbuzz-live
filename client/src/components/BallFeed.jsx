import { useRef, useEffect } from 'react';

function BallBadge({ ball }) {
  let cls = 'ball-badge';
  let label = ball.runs;
  if (ball.is_wicket) { cls += ' wicket'; label = 'W'; }
  else if (ball.extra_type === 'wide') { cls += ' wide'; label = 'Wd'; }
  else if (ball.extra_type === 'no-ball') { cls += ' noball'; label = 'Nb'; }
  else if (ball.runs === 6) cls += ' six';
  else if (ball.runs === 4) cls += ' four';
  else if (ball.runs === 0) cls += ' dot';
  return <span className={cls} aria-label={`Ball: ${label}`}>{label}</span>;
}

export default function BallFeed({ balls }) {
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [balls.length]);

  if (!balls.length) {
    return (
      <div className="ball-feed empty" role="status">
        <p>Waiting for first delivery…</p>
      </div>
    );
  }

  const byOver = {};
  for (const b of balls) {
    const key = `${b.innings}-${b.over_num}`;
    if (!byOver[key]) byOver[key] = { innings: b.innings, over: b.over_num, balls: [] };
    byOver[key].balls.push(b);
  }

  const latestBall = balls.at(-1);

  return (
    <div className="ball-feed" role="log" aria-live="polite" aria-label="Ball-by-ball feed">
      {latestBall && (
        <div className="latest-ball">
          <BallBadge ball={latestBall} />
          <div className="latest-ball-info">
            <div className="latest-ball-header">
              <strong>{latestBall.batsman}</strong>
              <span className="vs-txt">vs</span>
              <span>{latestBall.bowler}</span>
              <span className="over-txt">Over {latestBall.over_num + 1}.{latestBall.ball_num + 1}</span>
            </div>
            <div className="commentary">{latestBall.commentary || '…'}</div>
          </div>
        </div>
      )}

      <div className="over-history">
        {Object.values(byOver).reverse().map(({ innings, over, balls: obs }) => {
          const runsInOver = obs.reduce((s, b) => s + b.runs + b.extras, 0);
          return (
            <div key={`${innings}-${over}`} className="over-row">
              <span className="over-label">
                <strong>Inn{innings} Ov{over + 1}</strong>
              </span>
              <span className="over-balls">
                {obs.map((b) => <BallBadge key={b.seq} ball={b} />)}
              </span>
              <span className="over-runs">{runsInOver} runs</span>
            </div>
          );
        })}
      </div>
      <div ref={endRef} />
    </div>
  );
}
