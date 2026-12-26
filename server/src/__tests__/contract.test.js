/**
 * Contract tests – verify every required API endpoint exists and returns
 * the correct shape, independent of a live database (uses mocks).
 */

const request = require('supertest');

// Mock DB and services before requiring app
jest.mock('../db/pool', () => ({
  query: jest.fn(),
  initSchema: jest.fn().mockResolvedValue(),
  pool: { on: jest.fn() },
}));

jest.mock('../services/redis', () => ({
  connect: jest.fn().mockResolvedValue(),
  publish: jest.fn().mockResolvedValue(),
  subscribe: jest.fn().mockResolvedValue(),
  checkRateLimit: jest.fn().mockResolvedValue(true),
  isAvailable: jest.fn().mockReturnValue(false),
}));

jest.mock('../services/simulator', () => ({
  start: jest.fn(),
  stop: jest.fn(),
  MATCH_ID: 'demo',
}));

jest.mock('../services/websocket', () => ({
  setupWebSocket: jest.fn().mockReturnValue({
    to: jest.fn().mockReturnThis(),
    emit: jest.fn(),
    on: jest.fn(),
    use: jest.fn(),
  }),
}));

jest.mock('../services/ai', () => ({
  generateCommentary: jest.fn().mockResolvedValue('Great shot!'),
  moderateChat: jest.fn().mockResolvedValue(false),
  askMatch: jest.fn().mockResolvedValue('Test answer'),
  inningsSummary: jest.fn().mockResolvedValue('Summary'),
  templateCommentary: jest.fn().mockReturnValue('Great shot!'),
}));

const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
process.env.JWT_SECRET = 'test-secret';
process.env.DATABASE_URL = 'postgresql://test';
process.env.NODE_ENV = 'test';

const { query } = require('../db/pool');

// Helper to create a valid token
function makeToken(role = 'fan') {
  return jwt.sign({ id: 'user-1', email: 'test@test.com', role, name: 'Test' }, 'test-secret', { expiresIn: '1h' });
}

let app;
beforeAll(async () => {
  // Stub DB for boot
  query.mockResolvedValue({ rows: [{ id: 'admin-1' }] });
  const mod = require('../index');
  app = mod.app;
  await new Promise((r) => setTimeout(r, 100));
});

afterAll(() => {
  jest.clearAllMocks();
});

describe('GET /api/health', () => {
  it('returns { status: "ok" }', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });
});

describe('POST /api/auth/signup', () => {
  it('requires email, password, name', async () => {
    const res = await request(app).post('/api/auth/signup').send({});
    expect(res.status).toBe(400);
  });

  it('creates a user and returns token + user', async () => {
    query
      .mockResolvedValueOnce({ rows: [] }) // no existing user
      .mockResolvedValueOnce({ rows: [{ id: 'u1', email: 'a@b.com', name: 'A', role: 'fan' }] });
    const res = await request(app)
      .post('/api/auth/signup')
      .send({ email: 'a@b.com', password: 'pass123', name: 'A' });
    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty('token');
    expect(res.body.user).toHaveProperty('email');
    expect(res.body.user).not.toHaveProperty('password');
  });
});

describe('POST /api/auth/login', () => {
  it('returns 401 on wrong credentials', async () => {
    query.mockResolvedValueOnce({ rows: [] });
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'x@y.com', password: 'wrong' });
    expect(res.status).toBe(401);
  });

  it('returns token on correct credentials', async () => {
    const hash = await bcrypt.hash('correct', 10);
    query.mockResolvedValueOnce({ rows: [{ id: 'u1', email: 'x@y.com', name: 'X', role: 'fan', password: hash }] });
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'x@y.com', password: 'correct' });
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('token');
  });
});

describe('GET /api/matches', () => {
  it('returns matches array', async () => {
    query.mockResolvedValueOnce({ rows: [{ id: 'demo', title: 'Demo Match', status: 'live' }] });
    const res = await request(app).get('/api/matches');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('matches');
    expect(Array.isArray(res.body.matches)).toBe(true);
  });
});

describe('GET /api/matches/:id/balls', () => {
  it('returns balls array with since filter', async () => {
    query.mockResolvedValueOnce({
      rows: [{ seq: 5, runs: 4, innings: 1, over_num: 0, ball_num: 4 }],
    });
    const res = await request(app).get('/api/matches/demo/balls?since=4');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('balls');
    expect(Array.isArray(res.body.balls)).toBe(true);
  });
});

describe('POST /api/matches/:id/predictions', () => {
  it('requires auth', async () => {
    const res = await request(app)
      .post('/api/matches/demo/predictions')
      .send({ innings: 1, over: 1, bucket: '0-5' });
    expect(res.status).toBe(401);
  });

  it('rejects invalid bucket', async () => {
    const res = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${makeToken()}`)
      .send({ innings: 1, over: 1, bucket: 'invalid' });
    expect(res.status).toBe(400);
  });

  it('creates prediction', async () => {
    query
      .mockResolvedValueOnce({ rows: [] }) // no existing locked prediction
      .mockResolvedValueOnce({ rows: [] }) // over not started
      .mockResolvedValueOnce({ rows: [{ id: 'p1', bucket: '0-5', locked: false }] });
    const res = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${makeToken()}`)
      .send({ innings: 1, over: 1, bucket: '0-5' });
    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty('prediction');
  });
});

describe('GET /api/matches/:id/leaderboard', () => {
  it('returns leaderboard array', async () => {
    query.mockResolvedValueOnce({ rows: [{ name: 'Alice', total_score: 10 }] });
    const res = await request(app).get('/api/matches/demo/leaderboard');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('leaderboard');
  });
});

describe('POST /api/matches/:id/chat', () => {
  it('requires auth', async () => {
    const res = await request(app)
      .post('/api/matches/demo/chat')
      .send({ text: 'Hello!' });
    expect(res.status).toBe(401);
  });

  it('posts a message', async () => {
    query.mockResolvedValueOnce({
      rows: [{ id: 'm1', user_name: 'Test', text: 'Hello!', created_at: new Date() }],
    });
    const res = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${makeToken()}`)
      .send({ text: 'Hello!' });
    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty('message');
  });
});

describe('POST /api/matches/:id/ask', () => {
  it('returns an answer', async () => {
    query
      .mockResolvedValueOnce({ rows: [{ id: 'demo', title: 'Demo', team_home: 'A', team_away: 'B', status: 'live', current_innings: 1, meta: {} }] })
      .mockResolvedValueOnce({ rows: [] });
    const res = await request(app)
      .post('/api/matches/demo/ask')
      .send({ question: 'Who is the top scorer?' });
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('answer');
  });
});

describe('POST /api/matches/:id/simulate (admin only)', () => {
  it('rejects non-admin', async () => {
    const res = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${makeToken('fan')}`)
      .send({});
    expect(res.status).toBe(403);
  });

  it('allows admin', async () => {
    const res = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${makeToken('admin')}`)
      .send({});
    expect(res.status).toBe(200);
  });
});

describe('Bearer token enforcement', () => {
  it('rejects missing token on protected routes', async () => {
    const res = await request(app).post('/api/matches/demo/chat').send({ text: 'hi' });
    expect(res.status).toBe(401);
  });
  it('rejects malformed token', async () => {
    const res = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', 'Bearer bad-token')
      .send({ text: 'hi' });
    expect(res.status).toBe(401);
  });
});
