/**
 * WebSocket hub – uses Socket.IO rooms per matchId.
 * On connect with ?since=<seq>, replays all missed balls first (in order),
 * then joins the live room. G1: also subscribes to Redis channel so
 * multiple Node instances can fan-out through the same Redis bus.
 */

const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const { query } = require('../db/pool');
const { subscribe } = require('./redis');

function setupWebSocket(httpServer, corsOrigin) {
  const io = new Server(httpServer, {
    cors: { origin: corsOrigin || '*', methods: ['GET', 'POST'] },
    transports: ['websocket', 'polling'],
    path: '/ws',           // Socket.IO path
  });

  // Auth middleware (optional – fans can be anonymous)
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token || socket.handshake.query?.token;
    if (token) {
      try {
        socket.user = jwt.verify(token, process.env.JWT_SECRET);
      } catch {}
    }
    next();
  });

  io.on('connection', async (socket) => {
    const { matchId, since } = socket.handshake.query;
    if (!matchId) { socket.disconnect(); return; }

    const sinceSeq = parseInt(since, 10) || 0;

    // Replay missed balls (M3)
    try {
      const { rows } = await query(
        `SELECT * FROM balls WHERE match_id = $1 AND seq > $2 ORDER BY seq ASC`,
        [matchId, sinceSeq]
      );
      for (const ball of rows) {
        socket.emit('ball', { type: 'ball', ...ball });
      }
    } catch (e) {
      console.error('[WS] Replay error:', e.message);
    }

    socket.join(matchId);

    socket.on('disconnect', () => {});
  });

  // Subscribe to Redis channels for each match (G1 fan-out)
  // We use a single wildcard subscription approach
  async function subscribeMatch(matchId) {
    await subscribe(`match:${matchId}`, (message) => {
      try {
        const data = typeof message === 'string' ? JSON.parse(message) : message;
        io.to(matchId).emit('ball', data);
      } catch {}
    });

    await subscribe(`chat:${matchId}`, (message) => {
      try {
        const data = typeof message === 'string' ? JSON.parse(message) : message;
        io.to(matchId).emit('chat', data);
      } catch {}
    });
  }

  // Subscribe to demo match immediately
  subscribeMatch('demo').catch(() => {});

  // Dynamically subscribe when new clients join a match
  const subscribedMatches = new Set(['demo']);
  io.on('connection', (socket) => {
    const { matchId } = socket.handshake.query;
    if (matchId && !subscribedMatches.has(matchId)) {
      subscribedMatches.add(matchId);
      subscribeMatch(matchId).catch(() => {});
    }
  });

  return io;
}

module.exports = { setupWebSocket };
