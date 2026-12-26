/**
 * Unit tests for the ball simulator logic (scoring, over tracking, etc.)
 */
const { templateCommentary } = require('../services/ai');

describe('templateCommentary', () => {
  it('returns wicket commentary', () => {
    const c = templateCommentary({ runs: 0, is_wicket: true, batsman: 'V. Kohli', bowler: 'B. Kumar', extra_type: null });
    expect(c).toMatch(/OUT/i);
    expect(c).toMatch(/V\. Kohli/);
  });
  it('returns six commentary', () => {
    const c = templateCommentary({ runs: 6, is_wicket: false, batsman: 'V. Kohli', bowler: 'B. Kumar', extra_type: null });
    expect(c).toMatch(/SIX/i);
  });
  it('returns four commentary', () => {
    const c = templateCommentary({ runs: 4, is_wicket: false, batsman: 'V. Kohli', bowler: 'B. Kumar', extra_type: null });
    expect(c).toMatch(/FOUR/i);
  });
  it('returns dot ball commentary', () => {
    const c = templateCommentary({ runs: 0, is_wicket: false, batsman: 'V. Kohli', bowler: 'B. Kumar', extra_type: null });
    expect(c).toMatch(/Dot/i);
  });
  it('returns wide commentary', () => {
    const c = templateCommentary({ runs: 0, is_wicket: false, batsman: 'V. Kohli', bowler: 'B. Kumar', extra_type: 'wide' });
    expect(c).toMatch(/Wide/i);
  });
});

describe('Bucket scoring logic', () => {
  const buckets = ['0-5', '6-10', '11+'];
  function scorePrediction(predicted, actual) {
    if (predicted === actual) return 10;
    const diff = Math.abs(buckets.indexOf(predicted) - buckets.indexOf(actual));
    if (diff === 1) return 3;
    return 0;
  }
  function runsToBucket(runs) {
    return runs <= 5 ? '0-5' : runs <= 10 ? '6-10' : '11+';
  }

  it('exact match scores 10', () => {
    expect(scorePrediction('0-5', '0-5')).toBe(10);
    expect(scorePrediction('6-10', '6-10')).toBe(10);
    expect(scorePrediction('11+', '11+')).toBe(10);
  });
  it('adjacent bucket scores 3', () => {
    expect(scorePrediction('0-5', '6-10')).toBe(3);
    expect(scorePrediction('11+', '6-10')).toBe(3);
  });
  it('non-adjacent bucket scores 0', () => {
    expect(scorePrediction('0-5', '11+')).toBe(0);
  });
  it('runs map to correct buckets', () => {
    expect(runsToBucket(0)).toBe('0-5');
    expect(runsToBucket(5)).toBe('0-5');
    expect(runsToBucket(6)).toBe('6-10');
    expect(runsToBucket(10)).toBe('6-10');
    expect(runsToBucket(11)).toBe('11+');
    expect(runsToBucket(20)).toBe('11+');
  });
});

describe('Scoreboard calculation', () => {
  function calcOvers(legalBalls) {
    const over = Math.floor(legalBalls / 6);
    const ball = legalBalls % 6;
    return `${over}.${ball}`;
  }
  function calcRunRate(runs, legalBalls) {
    if (legalBalls === 0) return 0;
    return parseFloat(((runs / legalBalls) * 6).toFixed(2));
  }

  it('calculates overs correctly', () => {
    expect(calcOvers(0)).toBe('0.0');
    expect(calcOvers(6)).toBe('1.0');
    expect(calcOvers(7)).toBe('1.1');
    expect(calcOvers(12)).toBe('2.0');
  });
  it('calculates run rate correctly', () => {
    expect(calcRunRate(30, 30)).toBe(6.0);   // 30 runs in 5 overs = 6.0
    expect(calcRunRate(0, 0)).toBe(0);
    expect(calcRunRate(12, 12)).toBe(6.0);
  });
});

describe('Rate limit logic', () => {
  function slidingWindow(timestamps, now, windowMs, limit) {
    const valid = timestamps.filter((t) => now - t < windowMs);
    if (valid.length >= limit) return { allowed: false, timestamps: valid };
    valid.push(now);
    return { allowed: true, timestamps: valid };
  }

  it('allows up to limit messages', () => {
    let ts = [];
    const now = 1000000;
    for (let i = 0; i < 5; i++) {
      const result = slidingWindow(ts, now + i, 10000, 5);
      expect(result.allowed).toBe(true);
      ts = result.timestamps;
    }
    // 6th message should be blocked
    const result = slidingWindow(ts, now + 5, 10000, 5);
    expect(result.allowed).toBe(false);
  });

  it('allows after window expires', () => {
    let ts = [0, 1, 2, 3, 4]; // 5 messages at time 0–4
    const result = slidingWindow(ts, 15000, 10000, 5); // now = 15s, window = 10s
    expect(result.allowed).toBe(true); // old messages expired
  });
});
