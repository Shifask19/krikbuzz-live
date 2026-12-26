const express = require('express');
const { query } = require('../db/pool');
const { authMiddleware, adminOnly, optionalAuth } = require('../middleware/auth');
const { moderateChat, askMatch } = require('../services/ai');
const { checkRateLimit, publish } = require('../services/redis');

const router = express.Router();

// GET /api/matches
router.get('/', optionalAuth, async (req, res) => {
  try {
    const result = await query(
      'SELECT id, title, team_home, team_away, status, current_innings, meta, created_at FROM matches ORDER BY created_at DESC'
    );
    res.json({ matches: result.rows });
  } catch (e) {
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/matches/:id
router.get('/:id', optionalAuth, async (req, res) => {
  try {
    const result = await query('SELECT * FROM matches WHERE id = $1', [req.params.id]);
    if (!result.rows.length) return res.status(404).json({ error: 'Match not found' });
    const match = result.rows[0];

    // Build scoreboard from latest ball
    const scoreRes = await query(
      `SELECT score_runs, score_wickets, innings, over_num, ball_num
       FROM balls WHERE match_id = $1 ORDER BY seq DESC LIMIT 1`,
      [req.params.id]
    );
    const latest = scoreRes.rows[0];
    const legalBalls = latest ? latest.over_num * 6 + latest.ball_num : 0;
    const overs = latest ? `${latest.over_num}.${latest.ball_num}` : '0.0';
    const runRate = legalBalls > 0 ? ((latest.score_runs / legalBalls) * 6).toFixed(2) : '0.00';

    res.json({
      match,
      scoreboard: latest ? {
        runs: latest.score_runs,
        wickets: latest.score_wickets,
        overs,
        runRate: parseFloat(runRate),
        innings: latest.innings,
      } : { runs: 0, wickets: 0, overs: '0.0', runRate: 0, innings: 1 },
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/matches/:id/balls?since=<seq>
router.get('/:id/balls', async (req, res) => {
  try {
    const since = parseInt(req.query.since, 10) || 0;
    const limit = Math.min(parseInt(req.query.limit, 10) || 100, 500);
    const result = await query(
      `SELECT * FROM balls WHERE match_id = $1 AND seq > $2 ORDER BY seq ASC LIMIT $3`,
      [req.params.id, since, limit]
    );
    res.json({ balls: result.rows });
  } catch (e) {
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/matches/:id/scoreboard
router.get('/:id/scoreboard', async (req, res) => {
  try {
    const innings = parseInt(req.query.innings, 10) || 1;
    // Per-batsman stats
    const batsmenRes = await query(
      `SELECT batsman,
              SUM(runs) AS runs,
              COUNT(*) FILTER (WHERE extra_type IS NULL OR extra_type IN ('bye','leg-bye')) AS balls_faced,
              COUNT(*) FILTER (WHERE runs = 4) AS fours,
              COUNT(*) FILTER (WHERE runs = 6) AS sixes,
              BOOL_OR(is_wicket) AS is_out
       FROM balls WHERE match_id = $1 AND innings = $2
       GROUP BY batsman ORDER BY SUM(runs) DESC`,
      [req.params.id, innings]
    );
    // Per-bowler stats
    const bowlersRes = await query(
      `SELECT bowler,
              COUNT(*) FILTER (WHERE extra_type IS NULL OR extra_type IN ('bye','leg-bye')) AS balls_bowled,
              SUM(runs + extras) AS runs_given,
              COUNT(*) FILTER (WHERE is_wicket = TRUE) AS wickets
       FROM balls WHERE match_id = $1 AND innings = $2
       GROUP BY bowler ORDER BY COUNT(*) FILTER (WHERE is_wicket = TRUE) DESC, SUM(runs) ASC`,
      [req.params.id, innings]
    );
    res.json({ batsmen: batsmenRes.rows, bowlers: bowlersRes.rows });
  } catch (e) {
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/matches/:id/predictions
router.post('/:id/predictions', authMiddleware, async (req, res) => {
  try {
    const { innings, over, bucket } = req.body;
    if (!['0-5', '6-10', '11+'].includes(bucket))
      return res.status(400).json({ error: 'bucket must be 0-5, 6-10 or 11+' });
    if (!innings || over === undefined)
      return res.status(400).json({ error: 'innings and over required' });

    // Check if the over has already started (locked)
    const lockCheck = await query(
      `SELECT locked FROM predictions
       WHERE match_id = $1 AND user_id = $2 AND innings = $3 AND over_num = $4`,
      [req.params.id, req.user.id, innings, over]
    );
    if (lockCheck.rows.length > 0 && lockCheck.rows[0].locked) {
      return res.status(409).json({ error: 'Predictions locked – over has started' });
    }

    // Check via balls table if over already started
    const ballCheck = await query(
      `SELECT 1 FROM balls WHERE match_id = $1 AND innings = $2 AND over_num = $3 LIMIT 1`,
      [req.params.id, innings, over]
    );
    if (ballCheck.rows.length > 0) {
      return res.status(409).json({ error: 'Over has already started – predictions locked' });
    }

    const result = await query(
      `INSERT INTO predictions (match_id, user_id, innings, over_num, bucket)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (match_id, user_id, innings, over_num)
       DO UPDATE SET bucket = EXCLUDED.bucket, score = NULL
       RETURNING *`,
      [req.params.id, req.user.id, innings, over, bucket]
    );
    res.status(201).json({ prediction: result.rows[0] });
  } catch (e) {
    console.error('[Predict]', e.message);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/matches/:id/leaderboard
router.get('/:id/leaderboard', async (req, res) => {
  try {
    const result = await query(
      `SELECT u.name, u.id AS user_id,
              COALESCE(SUM(p.score), 0) AS total_score,
              COUNT(*) FILTER (WHERE p.score = 10) AS exact_hits,
              COUNT(*) FILTER (WHERE p.score = 3) AS near_hits,
              COUNT(p.id) AS predictions_count
       FROM predictions p
       JOIN users u ON u.id = p.user_id
       WHERE p.match_id = $1 AND p.score IS NOT NULL
       GROUP BY u.id, u.name
       ORDER BY total_score DESC, exact_hits DESC
       LIMIT 50`,
      [req.params.id]
    );
    res.json({ leaderboard: result.rows });
  } catch (e) {
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/matches/:id/chat?before=<id>&limit=50
router.get('/:id/chat', async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit, 10) || 50, 100);
    const result = await query(
      `SELECT id, user_name, text, created_at FROM chat_messages
       WHERE match_id = $1 ORDER BY created_at DESC LIMIT $2`,
      [req.params.id, limit]
    );
    res.json({ messages: result.rows.reverse() });
  } catch (e) {
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/matches/:id/chat
router.post('/:id/chat', authMiddleware, async (req, res) => {
  try {
    const { text } = req.body;
    if (!text || !text.trim()) return res.status(400).json({ error: 'text required' });
    if (text.length > 500) return res.status(400).json({ error: 'Message too long' });

    // Rate limit: 5 messages per 10 seconds per user per match
    const rateLimitKey = `chat:${req.params.id}:${req.user.id}`;
    const allowed = await checkRateLimit(rateLimitKey, 5, 10000);
    if (!allowed) return res.status(429).json({ error: 'Too many messages – slow down' });

    // AI moderation
    const blocked = await moderateChat(text);
    if (blocked) return res.status(422).json({ error: 'Message blocked by moderation' });

    const result = await query(
      `INSERT INTO chat_messages (match_id, user_id, user_name, text)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [req.params.id, req.user.id, req.user.name, text.trim()]
    );
    const msg = result.rows[0];

    // Fan-out via Redis pub/sub → Socket.IO
    await publish(`chat:${req.params.id}`, JSON.stringify({ type: 'chat', ...msg }));

    // Also emit directly if using same process
    const io = req.app.get('io');
    if (io) io.to(req.params.id).emit('chat', { type: 'chat', ...msg });

    res.status(201).json({ message: msg });
  } catch (e) {
    console.error('[Chat]', e.message);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/matches/:id/ask
router.post('/:id/ask', optionalAuth, async (req, res) => {
  try {
    const { question } = req.body;
    if (!question) return res.status(400).json({ error: 'question required' });

    const matchRes = await query('SELECT * FROM matches WHERE id = $1', [req.params.id]);
    if (!matchRes.rows.length) return res.status(404).json({ error: 'Match not found' });

    // Build grounded data from DB
    const ballsRes = await query(
      `SELECT innings, over_num, ball_num, batsman, bowler, runs, extras,
              extra_type, is_wicket, wicket_type, score_runs, score_wickets
       FROM balls WHERE match_id = $1 ORDER BY seq ASC`,
      [req.params.id]
    );

    // Aggregate per batsman and bowler
    const batsmen = {}, bowlers = {};
    for (const b of ballsRes.rows) {
      if (!batsmen[b.batsman]) batsmen[b.batsman] = { runs: 0, balls: 0, fours: 0, sixes: 0 };
      batsmen[b.batsman].runs += b.runs;
      if (!b.extra_type) batsmen[b.batsman].balls++;
      if (b.runs === 4) batsmen[b.batsman].fours++;
      if (b.runs === 6) batsmen[b.batsman].sixes++;

      if (!bowlers[b.bowler]) bowlers[b.bowler] = { runs: 0, wickets: 0, balls: 0 };
      bowlers[b.bowler].runs += b.runs + b.extras;
      if (b.is_wicket) bowlers[b.bowler].wickets++;
      if (!b.extra_type || b.extra_type === 'bye' || b.extra_type === 'leg-bye') bowlers[b.bowler].balls++;
    }

    const latest = ballsRes.rows.at(-1);
    const matchData = {
      title: matchRes.rows[0].title,
      teamHome: matchRes.rows[0].team_home,
      teamAway: matchRes.rows[0].team_away,
      status: matchRes.rows[0].status,
      currentScore: latest ? { runs: latest.score_runs, wickets: latest.score_wickets } : null,
      innings: matchRes.rows[0].current_innings,
      target: matchRes.rows[0].meta?.target || null,
      batsmen,
      bowlers,
      totalBalls: ballsRes.rows.length,
    };

    const answer = await askMatch(question, matchData);
    res.json({ answer });
  } catch (e) {
    console.error('[Ask]', e.message);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/matches/:id/simulate (admin only)
router.post('/:id/simulate', authMiddleware, adminOnly, async (req, res) => {
  try {
    const { action } = req.body;
    if (action === 'reset') {
      const sim = req.app.get('simulator');
      if (sim) { sim.stop(); setTimeout(() => sim.start(req.app.get('io')), 500); }
      return res.json({ status: 'reset scheduled' });
    }
    res.json({ status: 'ok', message: 'Simulator is running automatically' });
  } catch (e) {
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/matches (admin – create match)
router.post('/', authMiddleware, adminOnly, async (req, res) => {
  try {
    const { id, title, team_home, team_away } = req.body;
    if (!id || !title || !team_home || !team_away)
      return res.status(400).json({ error: 'id, title, team_home, team_away required' });

    const result = await query(
      `INSERT INTO matches (id, title, team_home, team_away, status)
       VALUES ($1, $2, $3, $4, 'live') RETURNING *`,
      [id, title, team_home, team_away]
    );
    res.status(201).json({ match: result.rows[0] });
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: 'Match ID already exists' });
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;
