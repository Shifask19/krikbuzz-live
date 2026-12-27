require('dotenv').config();
const http = require('http');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const path = require('path');

const { initSchema, query } = require('./db/pool');
const { connect: connectRedis } = require('./services/redis');
const { setupWebSocket } = require('./services/websocket');
const { start: startSimulator, stop: stopSimulator } = require('./services/simulator');
const bcrypt = require('bcryptjs');

const app = express();
const server = http.createServer(app);

const PORT = process.env.PORT || 4000;
const CORS_ORIGIN = process.env.CORS_ORIGIN || '*';

// ── Middleware ────────────────────────────────────────────────────────────────
app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));
app.use(compression());
app.use(cors({ origin: CORS_ORIGIN, credentials: true }));
app.use(express.json({ limit: '1mb' }));

// ── Health ────────────────────────────────────────────────────────────────────
app.get('/api/health', (_, res) => res.json({ status: 'ok' }));

// ── Routes ────────────────────────────────────────────────────────────────────
app.use('/api/auth', require('./routes/auth'));
app.use('/api/matches', require('./routes/matches'));

// ── Serve React build in production ──────────────────────────────────────────
if (process.env.NODE_ENV === 'production') {
  const staticPath = path.join(__dirname, '../../client/dist');
  app.use(express.static(staticPath));
  app.get('*', (_, res) => res.sendFile(path.join(staticPath, 'index.html')));
}

// ── 404 handler ───────────────────────────────────────────────────────────────
app.use((req, res) => res.status(404).json({ error: 'Not found' }));

// ── Error handler ─────────────────────────────────────────────────────────────
app.use((err, req, res, _next) => {
  console.error('[Express]', err.message);
  res.status(500).json({ error: 'Internal server error' });
});

// ── Boot ──────────────────────────────────────────────────────────────────────
async function boot() {
  // DB schema – retry up to 10 times so the server survives a slow Postgres start
  const MAX_RETRIES = 10;
  const RETRY_DELAY_MS = 3000;
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      await initSchema();
      break;
    } catch (e) {
      if (attempt === MAX_RETRIES) throw e;
      console.warn(`[Boot] DB not ready (attempt ${attempt}/${MAX_RETRIES}): ${e.message}. Retrying in ${RETRY_DELAY_MS / 1000}s…`);
      await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
    }
  }

  // Seed admin account
  const adminEmail = (process.env.ADMIN_EMAIL || 'admin@krikbuzz.live').toLowerCase();
  const adminPwd = process.env.ADMIN_PASSWORD || 'Admin@123';
  const existing = await query('SELECT id FROM users WHERE email = $1', [adminEmail]);
  if (!existing.rows.length) {
    const hash = await bcrypt.hash(adminPwd, 10);
    await query(
      `INSERT INTO users (email, password, name, role) VALUES ($1, $2, 'Admin', 'admin')
       ON CONFLICT (email) DO NOTHING`,
      [adminEmail, hash]
    );
    console.log(`[Boot] Admin created: ${adminEmail}`);
  }

  // Redis (non-fatal – falls back to in-process mode automatically)
  await connectRedis();

  // WebSocket
  const io = setupWebSocket(server, CORS_ORIGIN);
  app.set('io', io);

  // Ball simulator
  startSimulator(io);
  app.set('simulator', { stop: stopSimulator, start: startSimulator });

  server.listen(PORT, () => {
    console.log(`[Server] KrikBuzz Live running on http://localhost:${PORT}`);
    console.log(`[Server] WebSocket path: /ws`);
  });
}

boot().catch((e) => {
  console.error('[Boot] Fatal:', e.message);
  process.exit(1);
});

// Graceful shutdown
process.on('SIGTERM', () => { stopSimulator(); server.close(() => process.exit(0)); });
process.on('SIGINT', () => { stopSimulator(); server.close(() => process.exit(0)); });

module.exports = { app, server }; // for tests
