/**
 * Redis service – used for pub/sub fan-out (G1) and chat rate limiting.
 * Falls back gracefully if Redis is unavailable.
 */

const { createClient } = require('redis');

let publisher = null;
let subscriber = null;
let available = false;

const handlers = new Map(); // channel -> Set<function>

async function connect() {
  if (!process.env.REDIS_URL) {
    console.log('[Redis] REDIS_URL not set – running without Redis (single-instance mode)');
    return;
  }
  try {
    // Upstash and other TLS Redis providers use rediss:// — handle both
    const isTLS = process.env.REDIS_URL.startsWith('rediss://');
    const clientOpts = {
      url: process.env.REDIS_URL,
      ...(isTLS && { socket: { tls: true, rejectUnauthorized: false } }),
    };
    publisher = createClient(clientOpts);
    subscriber = createClient(clientOpts);

    publisher.on('error', (e) => console.warn('[Redis publisher]', e.message));
    subscriber.on('error', (e) => console.warn('[Redis subscriber]', e.message));

    await publisher.connect();
    await subscriber.connect();
    available = true;
    console.log('[Redis] Connected');
  } catch (e) {
    console.warn('[Redis] Could not connect – falling back to in-process:', e.message);
    available = false;
  }
}

async function publish(channel, message) {
  const str = typeof message === 'string' ? message : JSON.stringify(message);
  if (available && publisher) {
    await publisher.publish(channel, str);
  } else {
    // In-process fallback: call handlers directly
    const set = handlers.get(channel);
    if (set) set.forEach((fn) => fn(str, channel));
  }
}

async function subscribe(channel, fn) {
  if (available && subscriber) {
    // Store handler for this channel
    if (!handlers.has(channel)) handlers.set(channel, new Set());
    handlers.get(channel).add(fn);
    await subscriber.subscribe(channel, fn);
  } else {
    // In-process fallback
    if (!handlers.has(channel)) handlers.set(channel, new Set());
    handlers.get(channel).add(fn);
  }
}

async function unsubscribe(channel, fn) {
  const set = handlers.get(channel);
  if (set) set.delete(fn);
  if (available && subscriber) {
    try { await subscriber.unsubscribe(channel); } catch {}
  }
}

// Rate limiting with sliding window (falls back to in-process Map)
const rateLimitStore = new Map();

async function checkRateLimit(key, limit, windowMs) {
  const now = Date.now();
  if (available && publisher) {
    // Use Redis sorted set
    const redisKey = `rl:${key}`;
    const windowStart = now - windowMs;
    await publisher.zRemRangeByScore(redisKey, '-inf', windowStart);
    const count = await publisher.zCard(redisKey);
    if (count >= limit) return false;
    await publisher.zAdd(redisKey, { score: now, value: `${now}-${Math.random()}` });
    await publisher.expire(redisKey, Math.ceil(windowMs / 1000) + 1);
    return true;
  } else {
    // In-process sliding window
    if (!rateLimitStore.has(key)) rateLimitStore.set(key, []);
    const timestamps = rateLimitStore.get(key).filter((t) => now - t < windowMs);
    if (timestamps.length >= limit) {
      rateLimitStore.set(key, timestamps);
      return false;
    }
    timestamps.push(now);
    rateLimitStore.set(key, timestamps);
    return true;
  }
}

module.exports = { connect, publish, subscribe, unsubscribe, checkRateLimit, isAvailable: () => available };
