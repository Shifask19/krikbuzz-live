import { io } from 'socket.io-client';

let socket = null;

export function connectSocket(matchId, lastSeq = 0) {
  if (socket) socket.disconnect();
  const token = localStorage.getItem('kb_token');
  const base = import.meta.env.VITE_API_URL || '';
  socket = io(base, {
    path: '/ws',
    query: { matchId, since: lastSeq },
    auth: token ? { token } : {},
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionDelay: 1000,
    reconnectionAttempts: Infinity,
  });
  return socket;
}

export function getSocket() {
  return socket;
}

export function disconnectSocket() {
  if (socket) { socket.disconnect(); socket = null; }
}
