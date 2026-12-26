const MEDALS = ['🥇', '🥈', '🥉'];
const MEDAL_CLS = ['gold', 'silver', 'bronze'];

export default function Leaderboard({ data, loading }) {
  if (loading) {
    return (
      <div className="leaderboard card">
        <h3>🏆 Leaderboard</h3>
        <p className="muted">Loading…</p>
      </div>
    );
  }
  if (!data || data.length === 0) {
    return (
      <div className="leaderboard card">
        <h3>🏆 Leaderboard</h3>
        <p className="muted">No scores yet — be the first to predict!</p>
      </div>
    );
  }

  const top3 = data.slice(0, 3);
  const rest = data.slice(3);
  const maxScore = data[0]?.total_score || 1;

  return (
    <div className="leaderboard card" role="region" aria-label="Prediction leaderboard">
      <h3>🏆 Leaderboard</h3>

      {top3.length > 0 && (
        <div className="podium" aria-label="Top 3 fans">
          {top3.map((row, i) => (
            <div key={row.user_id} className={`podium-card ${MEDAL_CLS[i]}`}>
              <div className="podium-medal">{MEDALS[i]}</div>
              <div className="podium-name" title={row.name}>{row.name}</div>
              <div className="podium-score">{row.total_score} pts</div>
            </div>
          ))}
        </div>
      )}

      {rest.length > 0 && (
        <table className="lb-table" aria-label="Full leaderboard">
          <thead>
            <tr>
              <th scope="col">#</th>
              <th scope="col">Fan</th>
              <th scope="col">Pts</th>
              <th scope="col">Accuracy</th>
            </tr>
          </thead>
          <tbody>
            {rest.map((row, i) => {
              const acc = maxScore > 0 ? Math.round((row.total_score / maxScore) * 100) : 0;
              return (
                <tr key={row.user_id}>
                  <td className="lb-rank">{i + 4}</td>
                  <td className="lb-name">{row.name}</td>
                  <td className="lb-score">{row.total_score}</td>
                  <td>
                    <div className="accuracy-bar-track">
                      <div className="accuracy-bar-fill" style={{ width: `${acc}%` }} />
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}
