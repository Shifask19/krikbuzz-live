export default function InningsSummary({ summary, onDismiss }) {
  if (!summary) return null;
  return (
    <div className="innings-summary-overlay" role="dialog" aria-modal="true" aria-label="Innings summary">
      <div className="innings-summary-card">
        <h2>🏏 Innings {summary.innings} Summary</h2>
        {summary.target && <p className="target-line">Target set: <strong>{summary.target}</strong></p>}
        <div className="summary-text" dangerouslySetInnerHTML={{ __html: (summary.summary || '').replace(/•/g, '<br/>•') }} />
        <button className="btn-primary" onClick={onDismiss} aria-label="Dismiss innings summary">Continue watching</button>
      </div>
    </div>
  );
}
