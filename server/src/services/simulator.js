/**
 * Ball simulator – drives the demo match forever.
 * Delivers at least one ball every 3 seconds.
 * Simulates 2 innings × 20 overs, then resets and loops.
 */

const { query } = require('../db/pool');
const { generateCommentary, inningsSummary } = require('./ai');
const { publish } = require('./redis');

const MATCH_ID = 'demo';
const INTERVAL_MS = 3000; // one ball every 3 s
const OVERS_PER_INNINGS = 20;
const BALLS_PER_OVER = 6;
const MAX_WICKETS = 10;

const TEAMS = {
  home: {
    name: 'Mumbai Mighty',
    batsmen: ['R. Sharma', 'S. Dhawan', 'V. Kohli', 'S. Iyer', 'H. Pandya', 'K. Pollard', 'D. Karthik', 'J. Bumrah', 'B. Kumar', 'Y. Chahal', 'M. Siraj'],
    bowlers: ['J. Bumrah', 'B. Kumar', 'Y. Chahal', 'H. Pandya', 'K. Pollard'],
  },
  away: {
    name: 'Chennai Super Kings',
    batsmen: ['R. Gaikwad', 'F. du Plessis', 'M. Rayudu', 'S. Raina', 'M. Dhoni', 'D. Conway', 'R. Jadeja', 'D. Bravo', 'S. Thakur', 'P. Chawla', 'D. Chahar'],
    bowlers: ['D. Chahar', 'S. Thakur', 'D. Bravo', 'P. Chawla', 'R. Jadeja'],
  },
};

// Global simulator state
let state = null;
let timer = null;
let ioRef = null;

function freshState() {
  return {
    innings: 1,
    over: 0,
    ball: 0,         // legal balls in current over (0-5)
    rawBall: 0,      // ball index including extras
    scoreRuns: 0,
    scoreWickets: 0,
    seq: 0,
    battingTeam: 'home',
    bowlingTeam: 'away',
    batsmen: [0, 1], // indices into batting team's batsmen array
    nextBatsman: 2,
    bowlerIndex: 0,
    target: null,    // set after innings 1
    inningsRuns: [0, 0],
  };
}

function pickBowler(s) {
  const bowlers = TEAMS[s.bowlingTeam].bowlers;
  return bowlers[s.bowlerIndex % bowlers.length];
}

function pickBatsman(s, pos) {
  const batsmen = TEAMS[s.battingTeam].batsmen;
  return batsmen[s.batsmen[pos] % batsmen.length];
}

function randomBall(s) {
  const rnd = Math.random();
  let runs = 0, extras = 0, extraType = null, isWicket = false, wicketType = null;

  // Extra probabilities
  if (rnd < 0.06) { extraType = 'wide'; extras = 1; }
  else if (rnd < 0.08) { extraType = 'no-ball'; extras = 1; }
  else if (rnd < 0.085) { extraType = 'bye'; extras = 1; }
  else {
    // Legal delivery
    const r = Math.random();
    if (r < 0.35) runs = 0;
    else if (r < 0.60) runs = 1;
    else if (r < 0.70) runs = 2;
    else if (r < 0.75) runs = 3;
    else if (r < 0.87) runs = 4;
    else if (r < 0.93) runs = 6;
    else {
      // wicket
      isWicket = true;
      const types = ['bowled', 'caught', 'lbw', 'run-out', 'stumped'];
      wicketType = types[Math.floor(Math.random() * types.length)];
    }
  }

  return { runs, extras, extraType, isWicket, wicketType };
}

async function getLastSeq() {
  const res = await query(
    'SELECT COALESCE(MAX(seq), 0) AS seq FROM balls WHERE match_id = $1',
    [MATCH_ID]
  );
  return parseInt(res.rows[0].seq, 10);
}

async function resetMatch() {
  // Keep all balls for history but mark match as live again, clearing score
  await query(`DELETE FROM balls WHERE match_id = $1`, [MATCH_ID]);
  await query(`UPDATE matches SET status = 'live', current_innings = 1, meta = '{}' WHERE id = $1`, [MATCH_ID]);
  await query(`UPDATE predictions SET locked = TRUE WHERE match_id = $1`, [MATCH_ID]);
  state = freshState();
  console.log('[Sim] Demo match reset – starting new loop');
}

async function ensureMatch() {
  const res = await query('SELECT * FROM matches WHERE id = $1', [MATCH_ID]);
  if (res.rows.length === 0) {
    await query(
      `INSERT INTO matches (id, title, team_home, team_away, status, current_innings)
       VALUES ($1, $2, $3, $4, 'live', 1)`,
      [MATCH_ID, 'KrikBuzz Demo T20', TEAMS.home.name, TEAMS.away.name]
    );
    console.log('[Sim] Created demo match');
  } else if (res.rows[0].status === 'completed') {
    await resetMatch();
    return;
  }

  // Restore state from stored balls
  const lastSeq = await getLastSeq();
  if (lastSeq === 0) {
    state = freshState();
    return;
  }

  // Rebuild state from DB
  const ballsRes = await query(
    'SELECT * FROM balls WHERE match_id = $1 ORDER BY seq ASC',
    [MATCH_ID]
  );
  const balls = ballsRes.rows;
  state = freshState();

  for (const b of balls) {
    state.seq = b.seq;
    state.scoreRuns = b.score_runs;
    state.scoreWickets = b.score_wickets;
    state.innings = b.innings;
    if (!b.extra_type || b.extra_type === 'bye' || b.extra_type === 'leg-bye') {
      // Legal ball
      state.ball++;
      if (state.ball >= BALLS_PER_OVER) {
        state.ball = 0;
        state.over++;
        state.bowlerIndex++;
      }
    }
    if (b.is_wicket) {
      state.scoreWickets++;
      state.batsmen[1] = state.nextBatsman++;
    }
  }

  const matchRow = res.rows[0];
  state.innings = matchRow.current_innings;
  state.target = matchRow.meta?.target || null;
  console.log(`[Sim] Restored state: innings ${state.innings}, seq ${state.seq}`);
}

async function scorePredictions(innings, over) {
  // Get actual runs for this over
  const res = await query(
    `SELECT SUM(runs + extras) AS total FROM balls
     WHERE match_id = $1 AND innings = $2 AND over_num = $3`,
    [MATCH_ID, innings, over]
  );
  const total = parseInt(res.rows[0].total || 0, 10);
  const actual = total <= 5 ? '0-5' : total <= 10 ? '6-10' : '11+';

  // Score all locked predictions for this over
  const preds = await query(
    `SELECT id, bucket FROM predictions
     WHERE match_id = $1 AND innings = $2 AND over_num = $3 AND locked = TRUE AND score IS NULL`,
    [MATCH_ID, innings, over]
  );

  for (const p of preds.rows) {
    let score = 0;
    if (p.bucket === actual) score = 10;
    else {
      // Adjacent bucket scores 3
      const buckets = ['0-5', '6-10', '11+'];
      const diff = Math.abs(buckets.indexOf(p.bucket) - buckets.indexOf(actual));
      if (diff === 1) score = 3;
    }
    await query('UPDATE predictions SET score = $1 WHERE id = $2', [score, p.id]);
  }
}

async function lockPredictions(innings, over) {
  await query(
    `UPDATE predictions SET locked = TRUE
     WHERE match_id = $1 AND innings = $2 AND over_num = $3 AND locked = FALSE`,
    [MATCH_ID, innings, over]
  );
}

async function deliverBall() {
  if (!state) return;

  // Check innings-end conditions
  if (state.innings === 1 && (state.over >= OVERS_PER_INNINGS || state.scoreWickets >= MAX_WICKETS)) {
    // End innings 1
    state.inningsRuns[0] = state.scoreRuns;
    console.log(`[Sim] Innings 1 ended: ${state.scoreRuns}/${state.scoreWickets}`);

    // AI innings summary (non-blocking)
    const ballsRes = await query(
      'SELECT * FROM balls WHERE match_id = $1 AND innings = 1 ORDER BY seq',
      [MATCH_ID]
    );
    inningsSummary(1, ballsRes.rows, state.scoreRuns, state.scoreWickets)
      .then(async (summary) => {
        await query(
          `UPDATE matches SET meta = meta || $1 WHERE id = $2`,
          [JSON.stringify({ innings1Summary: summary, target: state.scoreRuns + 1 }), MATCH_ID]
        );
        if (ioRef) ioRef.to(MATCH_ID).emit('innings_summary', { innings: 1, summary, target: state.scoreRuns + 1 });
      })
      .catch(() => {});

    // Transition to innings 2
    state.innings = 2;
    state.over = 0;
    state.ball = 0;
    state.target = state.scoreRuns + 1;
    state.scoreRuns = 0;
    state.scoreWickets = 0;
    state.battingTeam = 'away';
    state.bowlingTeam = 'home';
    state.batsmen = [0, 1];
    state.nextBatsman = 2;
    state.bowlerIndex = 0;

    await query(
      `UPDATE matches SET current_innings = 2, meta = jsonb_set(COALESCE(meta, '{}'), '{target}', $1::text::jsonb) WHERE id = $2`,
      [state.target, MATCH_ID]
    );
    return;
  }

  if (state.innings === 2 && (
    state.over >= OVERS_PER_INNINGS ||
    state.scoreWickets >= MAX_WICKETS ||
    (state.target && state.scoreRuns >= state.target)
  )) {
    // Match over – score final over predictions then reset
    await scorePredictions(state.innings, state.over);
    state.inningsRuns[1] = state.scoreRuns;
    console.log(`[Sim] Match completed. Innings 2: ${state.scoreRuns}/${state.scoreWickets}. Resetting in 10s…`);

    const ballsRes = await query(
      'SELECT * FROM balls WHERE match_id = $1 AND innings = 2 ORDER BY seq',
      [MATCH_ID]
    );
    inningsSummary(2, ballsRes.rows, state.scoreRuns, state.scoreWickets)
      .then(async (summary) => {
        await query(`UPDATE matches SET status = 'completed', meta = meta || $1 WHERE id = $2`,
          [JSON.stringify({ innings2Summary: summary }), MATCH_ID]);
        if (ioRef) ioRef.to(MATCH_ID).emit('innings_summary', { innings: 2, summary });
        if (ioRef) ioRef.to(MATCH_ID).emit('match_complete', { innings1: state.inningsRuns[0], innings2: state.inningsRuns[1] });
      })
      .catch(() => {});

    setTimeout(resetMatch, 10000);
    return;
  }

  // Lock predictions at start of each over
  if (state.ball === 0) {
    await lockPredictions(state.innings, state.over);
    if (state.over > 0) {
      await scorePredictions(state.innings, state.over - 1);
    }
  }

  const delivery = randomBall(state);
  const isLegal = !delivery.extraType || delivery.extraType === 'bye' || delivery.extraType === 'leg-bye';

  state.scoreRuns += delivery.runs + delivery.extras;
  if (delivery.isWicket) {
    state.scoreWickets++;
  }
  state.seq++;

  const batsman = pickBatsman(state, 0);
  const bowler = pickBowler(state);

  const ballData = {
    match_id: MATCH_ID,
    seq: state.seq,
    innings: state.innings,
    over_num: state.over,
    ball_num: state.ball,
    batsman,
    bowler,
    runs: delivery.runs,
    extras: delivery.extras,
    extra_type: delivery.extraType,
    is_wicket: delivery.isWicket,
    wicket_type: delivery.wicketType,
    score_runs: state.scoreRuns,
    score_wickets: state.scoreWickets,
  };

  // Persist ball
  await query(
    `INSERT INTO balls
     (match_id, seq, innings, over_num, ball_num, batsman, bowler, runs, extras,
      extra_type, is_wicket, wicket_type, score_runs, score_wickets)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
    [
      ballData.match_id, ballData.seq, ballData.innings, ballData.over_num, ballData.ball_num,
      ballData.batsman, ballData.bowler, ballData.runs, ballData.extras,
      ballData.extra_type, ballData.is_wicket, ballData.wicket_type,
      ballData.score_runs, ballData.score_wickets,
    ]
  );

  // Advance over counter on legal balls
  if (isLegal) {
    state.ball++;
    if (state.ball >= BALLS_PER_OVER) {
      state.ball = 0;
      state.over++;
      state.bowlerIndex++;
    }
  }

  // Rotate strike on 1 or 3 runs
  if ([1, 3].includes(delivery.runs)) {
    state.batsmen = [state.batsmen[1], state.batsmen[0]];
  }

  // Handle wicket
  if (delivery.isWicket) {
    state.batsmen[0] = state.nextBatsman++;
  }

  // Generate AI commentary asynchronously – never blocks fan-out
  generateCommentary(ballData)
    .then(async (commentary) => {
      await query('UPDATE balls SET commentary = $1 WHERE match_id = $2 AND seq = $3',
        [commentary, MATCH_ID, ballData.seq]);
      ballData.commentary = commentary;

      const payload = JSON.stringify({ type: 'ball', ...ballData });
      await publish(`match:${MATCH_ID}`, payload);
      if (ioRef) ioRef.to(MATCH_ID).emit('ball', { type: 'ball', ...ballData });
    })
    .catch(async () => {
      const payload = JSON.stringify({ type: 'ball', ...ballData });
      await publish(`match:${MATCH_ID}`, payload);
      if (ioRef) ioRef.to(MATCH_ID).emit('ball', { type: 'ball', ...ballData });
    });

  // Push notification for wickets (bonus)
  if (delivery.isWicket && ioRef) {
    ioRef.to(MATCH_ID).emit('wicket_alert', {
      batsman,
      wicketType: delivery.wicketType,
      score: `${state.scoreRuns}/${state.scoreWickets}`,
    });
  }
}

function start(io) {
  ioRef = io;
  ensureMatch()
    .then(() => {
      timer = setInterval(async () => {
        try { await deliverBall(); }
        catch (e) { console.error('[Sim] Error:', e.message); }
      }, INTERVAL_MS);
      console.log(`[Sim] Simulator running – ball every ${INTERVAL_MS}ms`);
    })
    .catch((e) => console.error('[Sim] Start error:', e.message));
}

function stop() {
  if (timer) { clearInterval(timer); timer = null; }
}

module.exports = { start, stop, MATCH_ID };
