import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useMatch } from '../hooks/useMatch.jsx';
import Scoreboard from '../components/Scoreboard';
import BallFeed from '../components/BallFeed';
import Predictions from '../components/Predictions';
import Leaderboard from '../components/Leaderboard';
import FanChat from '../components/FanChat';
import AskMatch from '../components/AskMatch';
import WicketAlert from '../components/WicketAlert';
import InningsSummary from '../components/InningsSummary';

const TABS = [
  { id: 'Live',    label: '⚡ Live' },
  { id: 'Predict', label: '🔮 Predict' },
  { id: 'Chat',    label: '💬 Chat' },
  { id: 'Ask AI',  label: '🤖 Ask AI' },
];

export default function MatchPage() {
  const { matchId } = useParams();
  const {
    match, scoreboard, balls, chat, leaderboard,
    inningsSummary, connected, error, wicketAlert,
    sendChat, submitPrediction, askQuestion, refreshLeaderboard,
  } = useMatch(matchId);
  const [tab, setTab] = useState('Live');
  const [dismissedSummary, setDismissedSummary] = useState(false);

  if (error) {
    return (
      <div className="match-page" role="main">
        <div className="error-state" role="alert">
          <p>⚠️ {error}</p>
          <button className="btn-primary" onClick={() => window.location.reload()}>Retry</button>
        </div>
      </div>
    );
  }

  if (!match) {
    return (
      <div className="match-page" role="main">
        <div className="loading-state" role="status">
          <div className="spinner" aria-hidden="true" />
          <p>Loading match…</p>
        </div>
      </div>
    );
  }

  const target = match.meta?.target || null;

  return (
    <div className="match-page" role="main">
      <WicketAlert alert={wicketAlert} />

      {inningsSummary && !dismissedSummary && (
        <InningsSummary summary={inningsSummary} onDismiss={() => setDismissedSummary(true)} />
      )}

      <Scoreboard match={match} scoreboard={scoreboard} connected={connected} target={target} />

      <div className="tab-bar" role="tablist" aria-label="Match sections">
        {TABS.map(({ id, label }) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            className={`tab-btn${tab === id ? ' active' : ''}`}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      <div role="tabpanel" aria-label={tab}>
        {tab === 'Live' && <BallFeed balls={balls} />}

        {tab === 'Predict' && (
          <div>
            <Predictions
              scoreboard={scoreboard}
              submitPrediction={submitPrediction}
              refreshLeaderboard={refreshLeaderboard}
            />
            <Leaderboard data={leaderboard} />
          </div>
        )}

        {tab === 'Chat' && (
          <FanChat messages={chat} sendChat={sendChat} />
        )}

        {tab === 'Ask AI' && (
          <AskMatch askQuestion={askQuestion} />
        )}
      </div>
    </div>
  );
}
