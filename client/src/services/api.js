const BASE = import.meta.env.VITE_API_URL || '';

function getToken() {
  return localStorage.getItem('kb_token');
}

async function request(method, path, body) {
  const headers = { 'Content-Type': 'application/json' };
  const token = getToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;

  let res;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (networkErr) {
    // fetch itself threw — server unreachable or network down
    throw Object.assign(
      new Error('Cannot reach server. Make sure it is running on port 4000.'),
      { status: 0, data: {} }
    );
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw Object.assign(
      new Error(data.error || `Request failed (${res.status})`),
      { status: res.status, data }
    );
  }
  return data;
}

export const api = {
  get: (path) => request('GET', path),
  post: (path, body) => request('POST', path, body),
  health: () => request('GET', '/api/health'),
  signup: (body) => request('POST', '/api/auth/signup', body),
  login: (body) => request('POST', '/api/auth/login', body),
  me: () => request('GET', '/api/auth/me'),
  matches: () => request('GET', '/api/matches'),
  match: (id) => request('GET', `/api/matches/${id}`),
  balls: (id, since = 0) => request('GET', `/api/matches/${id}/balls?since=${since}`),
  scoreboard: (id, innings = 1) => request('GET', `/api/matches/${id}/scoreboard?innings=${innings}`),
  predict: (id, body) => request('POST', `/api/matches/${id}/predictions`, body),
  leaderboard: (id) => request('GET', `/api/matches/${id}/leaderboard`),
  chat: (id) => request('GET', `/api/matches/${id}/chat`),
  sendChat: (id, text) => request('POST', `/api/matches/${id}/chat`, { text }),
  ask: (id, question) => request('POST', `/api/matches/${id}/ask`, { question }),
};
