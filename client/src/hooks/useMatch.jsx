import { useState, useEffect, useRef, useCallback } from 'react';
import { api } from '../services/api.js';
import { connectSocket, disconnectSocket } from '../services/socket.js';

export function useMatch(matchId) {
  const [match, setMatch] = useState(null);
  const [scoreboard, setScoreboard] = useState(null);
  const [balls, setBalls] = useState([]);
  const [chat, setChat] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [inningsSummary, setInningsSummary] = useState(null);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState(null);
  const [wicketAlert, setWicketAlert] = useState(null);

  const lastSeqRef = useRef(0);
  const ballsRef = useRef([]);

  const addBall = useCallback((ball) => {
    if (ballsRef.current.some((b) => b.seq === ball.seq)) return;
    ballsRef.current = [...ballsRef.current, ball].sort((a, b) => a.seq - b.seq);
    setBalls([...ballsRef.current]);
    lastSeqRef.current = Math.max(lastSeqRef.current, ball.seq);

    // Update scoreboard from ball data
    setScoreboard({
      runs: ball.score_runs,
      wickets: ball.score_wickets,
      overs: `${ball.over_num}.${ball.ball_num}`,
      runRate: ball.over_num * 6 + ball.ball_num > 0
        ? ((ball.score_runs / (ball.over_num * 6 + ball.ball_num)) * 6).toFixed(2)
        : '0.00',
      innings: ball.innings,
    });
  }, []);

  // Initial data load
  useEffect(() => {
    if (!matchId) return;
    setError(null);

    Promise.all([
      api.match(matchId),
      api.balls(matchId, 0),
      api.chat(matchId),
      api.leaderboard(matchId),
    ])
      .then(([matchData, ballsData, chatData, lbData]) => {
        setMatch(matchData.match);
        setScoreboard(matchData.scoreboard);
        ballsRef.current = ballsData.balls || [];
        setBalls([...ballsRef.current]);
        if (ballsRef.current.length > 0) {
          lastSeqRef.current = ballsRef.current.at(-1).seq;
        }
        setChat(chatData.messages || []);
        setLeaderboard(lbData.leaderboard || []);
      })
      .catch((e) => setError(e.message));
  }, [matchId]);

  // WebSocket connection
  useEffect(() => {
    if (!matchId) return;
    const sock = connectSocket(matchId, lastSeqRef.current);

    sock.on('connect', () => setConnected(true));
    sock.on('disconnect', () => setConnected(false));

    sock.on('ball', (ball) => {
      addBall(ball);
    });

    sock.on('chat', (msg) => {
      setChat((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        return [...prev, msg];
      });
    });

    sock.on('innings_summary', (data) => {
      setInningsSummary(data);
    });

    sock.on('wicket_alert', (data) => {
      setWicketAlert(data);
      setTimeout(() => setWicketAlert(null), 5000);
    });

    sock.on('match_complete', () => {
      api.match(matchId).then((d) => setMatch(d.match)).catch(() => {});
    });

    // On reconnect, the socket sends ?since=lastSeq so server replays missed balls
    sock.on('connect', () => {
      setConnected(true);
    });

    return () => { disconnectSocket(); };
  }, [matchId, addBall]);

  const refreshLeaderboard = useCallback(() => {
    api.leaderboard(matchId).then((d) => setLeaderboard(d.leaderboard || [])).catch(() => {});
  }, [matchId]);

  const sendChat = useCallback(async (text) => {
    await api.sendChat(matchId, text);
  }, [matchId]);

  const submitPrediction = useCallback(async (innings, over, bucket) => {
    return api.predict(matchId, { innings, over, bucket });
  }, [matchId]);

  const askQuestion = useCallback(async (question) => {
    return api.ask(matchId, question);
  }, [matchId]);

  return {
    match, scoreboard, balls, chat, leaderboard,
    inningsSummary, connected, error, wicketAlert,
    sendChat, submitPrediction, askQuestion, refreshLeaderboard,
    lastSeq: lastSeqRef.current,
  };
}
