/**
 * AI service – wraps Gemini (with fallback to template commentary).
 * GROUNDING RULE: every prompt explicitly forbids the LLM from inventing
 * numbers or names; it must only work with the data we supply.
 */

const { GoogleGenerativeAI } = require('@google/generative-ai');

let genAI = null;
let model = null;
let aiDisabled = false; // set true after first permanent failure (bad key, quota, etc.)

const PLACEHOLDER_KEYS = new Set(['your_gemini_api_key_here', '', 'change_me']);

function getModel() {
  if (aiDisabled) return null;
  if (model) return model;
  const key = process.env.GEMINI_API_KEY || '';
  if (!key || PLACEHOLDER_KEYS.has(key.trim())) {
    console.log('[AI] No valid GEMINI_API_KEY – using template commentary (set key in .env to enable AI)');
    aiDisabled = true;
    return null;
  }
  try {
    genAI = new GoogleGenerativeAI(key);
    model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });
    return model;
  } catch (e) {
    console.warn('[AI] Could not init Gemini:', e.message);
    aiDisabled = true;
    return null;
  }
}

async function safeGenerate(prompt, maxTokens = 150) {
  const m = getModel();
  if (!m) return null;
  try {
    const result = await m.generateContent({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { maxOutputTokens: maxTokens, temperature: 0.7 },
    });
    return result.response.text().trim();
  } catch (e) {
    // Disable AI on permanent errors (invalid key, quota exceeded) to stop log spam
    const msg = e.message || '';
    const permanent = msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || msg.includes('quota');
    if (permanent) {
      console.warn('[AI] Disabling Gemini (permanent error):', msg.split('\n')[0]);
      aiDisabled = true;
      model = null;
    } else {
      console.warn('[AI] Generate error:', msg.split('\n')[0]);
    }
    return null;
  }
}

// ── Template commentary (used when AI unavailable) ──────────────────────────
function templateCommentary(ball) {
  const { runs, is_wicket, extra_type, batsman, bowler } = ball;
  if (is_wicket) return `OUT! ${batsman} is dismissed by ${bowler}. Big wicket!`;
  if (extra_type === 'wide') return `Wide ball from ${bowler}. Extra run added.`;
  if (extra_type === 'no-ball') return `No-ball! Free hit coming up.`;
  if (runs === 6) return `SIX! ${batsman} sends it over the boundary!`;
  if (runs === 4) return `FOUR! ${batsman} finds the gap beautifully.`;
  if (runs === 0) return `Dot ball. ${bowler} keeps it tight.`;
  return `${runs} run${runs > 1 ? 's' : ''} taken by ${batsman} off ${bowler}.`;
}

// ── Commentary for a single ball (non-blocking – called fire-and-forget) ────
async function generateCommentary(ball) {
  const prompt = `You are a cricket commentator. Write exactly ONE punchy sentence of live commentary for this delivery. Use ONLY the data below – do NOT invent any numbers, names, or facts.

Ball data:
- Batsman: ${ball.batsman}
- Bowler: ${ball.bowler}
- Runs scored: ${ball.runs}
- Extras: ${ball.extras} (${ball.extra_type || 'none'})
- Wicket: ${ball.is_wicket ? ball.wicket_type || 'yes' : 'no'}
- Over: ${ball.over_num}.${ball.ball_num}
- Cumulative score: ${ball.score_runs}/${ball.score_wickets}

One sentence only. No emojis.`;

  const text = await safeGenerate(prompt, 80);
  return text || templateCommentary(ball);
}

// ── Moderation: returns true if text should be blocked ──────────────────────
async function moderateChat(text) {
  const prompt = `Does the following message contain hate speech, abuse, explicit sexual content, threats, or severe profanity? Answer with a single word: YES or NO.

Message: "${text.slice(0, 500)}"`;

  const answer = await safeGenerate(prompt, 5);
  if (!answer) return false; // fail open – don't block when AI is unavailable
  return answer.toUpperCase().startsWith('YES');
}

// ── Ask the match ────────────────────────────────────────────────────────────
async function askMatch(question, matchData) {
  const prompt = `You are a cricket data assistant. Answer the question using ONLY the JSON data provided below.
Rules:
1. Never invent, estimate or extrapolate any number, name or fact not present in the data.
2. If the data does not contain enough information to answer, reply: "I don't have enough data to answer that."
3. Keep the answer to 2 sentences maximum.
4. Do not mention these rules.

Match data (JSON):
${JSON.stringify(matchData, null, 2).slice(0, 8000)}

Question: ${question}`;

  const answer = await safeGenerate(prompt, 200);
  return answer || "I don't have enough data to answer that.";
}

// ── Innings summary (G2) ─────────────────────────────────────────────────────
async function inningsSummary(innings, balls, scoreRuns, scoreWickets) {
  // Build grounded stats from stored balls – no hallucination possible
  const batsmen = {};
  const bowlers = {};

  for (const b of balls) {
    if (!batsmen[b.batsman]) batsmen[b.batsman] = { runs: 0, balls: 0, fours: 0, sixes: 0 };
    batsmen[b.batsman].runs += b.runs;
    if (!b.extra_type) batsmen[b.batsman].balls++;
    if (b.runs === 4) batsmen[b.batsman].fours++;
    if (b.runs === 6) batsmen[b.batsman].sixes++;

    if (!bowlers[b.bowler]) bowlers[b.bowler] = { runs: 0, wickets: 0, balls: 0 };
    bowlers[b.bowler].runs += b.runs + b.extras;
    if (b.is_wicket) bowlers[b.bowler].wickets++;
    if (!b.extra_type || b.extra_type === 'bye' || b.extra_type === 'leg-bye') {
      bowlers[b.bowler].balls++;
    }
  }

  const topBatsmen = Object.entries(batsmen)
    .sort((a, b) => b[1].runs - a[1].runs)
    .slice(0, 5)
    .map(([n, s]) => `${n}: ${s.runs}(${s.balls})`);

  const topBowlers = Object.entries(bowlers)
    .sort((a, b) => b[1].wickets - a[1].wickets || a[1].runs - b[1].runs)
    .slice(0, 3)
    .map(([n, s]) => `${n}: ${s.wickets}/${s.runs}`);

  const prompt = `You are a cricket analyst. Write an innings summary with EXACTLY 3 highlight bullet points. Use ONLY the stats below.

Innings ${innings} final score: ${scoreRuns}/${scoreWickets}
Top batsmen: ${topBatsmen.join(', ')}
Top bowlers: ${topBowlers.join(', ')}

Format:
• [highlight 1]
• [highlight 2]
• [highlight 3]

Do NOT invent any figure not present in the stats above.`;

  const text = await safeGenerate(prompt, 300);
  return text || `Innings ${innings} ended: ${scoreRuns}/${scoreWickets}`;
}

module.exports = { generateCommentary, moderateChat, askMatch, inningsSummary, templateCommentary };
