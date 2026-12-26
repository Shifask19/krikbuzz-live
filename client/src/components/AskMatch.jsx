import { useState } from 'react';

const SUGGESTIONS = [
  'Who is the top scorer?',
  'Who took the most wickets?',
  'What is the current run rate?',
  'How many sixes have been hit?',
  'Who is the best bowler so far?',
];

export default function AskMatch({ askQuestion }) {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleAsk(q) {
    const qText = q || question;
    if (!qText.trim()) return;
    setLoading(true);
    setError('');
    setAnswer('');
    try {
      const d = await askQuestion(qText);
      setAnswer(d.answer);
    } catch (e) {
      setError(e.data?.error || e.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="ask-match card" role="region" aria-label="Ask the match">
      <h3>🤖 Ask the Match</h3>
      <p className="muted" style={{ marginBottom: 14 }}>
        Ask anything — answers come from real match data only.
      </p>

      <div className="ask-suggestions" aria-label="Suggested questions">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            className="suggestion-pill"
            onClick={() => { setQuestion(s); handleAsk(s); }}
          >
            {s}
          </button>
        ))}
      </div>

      <div className="ask-form">
        <input
          type="text"
          className="ask-input"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleAsk()}
          placeholder="e.g. Who hit the most sixes?"
          aria-label="Your question"
          maxLength={300}
        />
        <button
          className="btn-primary"
          onClick={() => handleAsk()}
          disabled={!question.trim() || loading}
          aria-busy={loading}
        >
          {loading ? '…' : 'Ask'}
        </button>
      </div>

      {loading && (
        <div className="ask-loading" role="status">
          <div className="spinner sm" aria-hidden="true" />
          Thinking…
        </div>
      )}
      {answer && (
        <div className="ask-answer" role="status" aria-label="Answer">
          <span className="ask-ai-icon">🤖</span>
          <span>{answer}</span>
        </div>
      )}
      {error && <p className="ask-error" role="alert">{error}</p>}
    </div>
  );
}
