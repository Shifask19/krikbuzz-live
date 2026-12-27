# 🏏 KrikBuzz Live

Real-time cricket match centre with AI commentary, predictions, fan chat, and "Ask the Match".

---

## Architecture

```
client/ (React + Vite, mobile-first)
  └─ Pages: Home, Match, Login, Signup
  └─ Components: Scoreboard, BallFeed, Predictions, Leaderboard, FanChat, AskMatch
  └─ Hooks: useAuth, useMatch (Socket.IO reconnect with ?since=seq)

server/ (Node.js + Express + Socket.IO)
  ├─ routes/auth.js       – signup, login (JWT + bcrypt)
  ├─ routes/matches.js    – matches, balls, predictions, leaderboard, chat, ask, simulate
  ├─ services/simulator.js – ball simulator (demo match, loops forever, every 3 s)
  ├─ services/ai.js        – Gemini commentary, moderation, Ask the Match, innings summary
  ├─ services/redis.js     – pub/sub fan-out + sliding-window rate limit
  ├─ services/websocket.js – Socket.IO hub with per-match rooms + Redis subscription
  └─ db/schema.sql         – PostgreSQL schema (users, matches, balls, predictions, chat)
```

---

## Quick Start (Docker – recommended)

```bash
# 1. Clone
git clone <repo-url> krikbuzz-live && cd krikbuzz-live

# 2. Set your Gemini API key (optional – falls back to template commentary)
export GEMINI_API_KEY=your_key_here

# 3. Start everything
docker compose up --build

# App:    http://localhost:4001
# API:    http://localhost:4000/api/health
```

---

## Local Development (no Docker)

### Prerequisites
- Node.js 18+
- PostgreSQL 14+
- Redis 7+ (optional – falls back to in-process)

### Server

```bash
cd server
cp .env.example .env        # edit DATABASE_URL, GEMINI_API_KEY
npm install
npm run dev                 # nodemon, port 4000
```

### Client

```bash
cd client
npm install
npm run dev                 # Vite, port 5173  (proxies /api and /ws to :4000)
```

### Admin account
Created automatically on first boot using `ADMIN_EMAIL` / `ADMIN_PASSWORD` from `.env`.  
Defaults: `admin@krikbuzz.live` / `Admin@123`

---

## Required API Contract

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/api/health` | — | `{ "status": "ok" }` |
| POST | `/api/auth/signup` | — | `{ email, password, name }` → `{ token, user }` |
| POST | `/api/auth/login` | — | `{ email, password }` → `{ token, user }` |
| GET | `/api/matches` | — | List all matches |
| GET | `/api/matches/:id` | — | Match + live scoreboard |
| GET | `/api/matches/:id/balls?since=<seq>` | — | All balls after seq |
| GET | `/api/matches/:id/scoreboard` | — | Per-batsman and per-bowler stats |
| POST | `/api/matches/:id/predictions` | fan | `{ innings, over, bucket }` |
| GET | `/api/matches/:id/leaderboard` | — | Sorted by points |
| GET | `/api/matches/:id/chat` | — | Recent messages |
| POST | `/api/matches/:id/chat` | fan | `{ text }` (rate-limited + AI-moderated) |
| POST | `/api/matches/:id/ask` | — | `{ question }` → `{ answer }` |
| POST | `/api/matches/:id/simulate` | **admin** | Trigger/reset simulator |

### WebSocket

```
ws://host/ws?matchId=<id>&since=<seq>
```

- Every ball is broadcast as `{ "type": "ball", "seq": <int>, ... }`
- Connecting with `?since=42` replays balls 43, 44, … before joining live stream
- Reconnection is automatic (Socket.IO); missed balls arrive in order on reconnect

---

## Walkthrough Q&A

**How does a reconnecting fan get missed balls?**  
The client stores its last `seq` in memory. On reconnect, Socket.IO re-sends `?since=lastSeq`. The server queries `SELECT * FROM balls WHERE match_id=$1 AND seq > $2 ORDER BY seq ASC` and streams them to the socket before the client joins the live room. No ball is ever skipped.

**How do you stop the AI from inventing stats?**  
Every AI prompt is built from SQL query results, not free text. The prompt explicitly says *"Use ONLY the JSON data below – do NOT invent, estimate or extrapolate any figure not present in the data."* If the data doesn't contain the answer, the prompt instructs the model to reply *"I don't have enough data to answer that."* Commentary is generated from the single ball row only. The model never sees free-form match descriptions.

**What breaks first at 100,000 fans?**  
The single Node.js process / Socket.IO server. Socket.IO fan-out is O(connections) in the same process. The fix is already in the code: `REDIS_URL` enables the Redis pub/sub adapter so you can run N Node instances behind a load balancer and each instance publishes once; Redis fans out to all instances. The PostgreSQL connection pool (max 20) would need PgBouncer at extreme scale. The ball simulator would need to move to a dedicated worker so it isn't competing with request handling.

---

## Features Implemented

| Req | Feature | ✓ |
|-----|---------|---|
| M1 | Auth & roles (fan / admin), JWT, bcrypt | ✓ |
| M2 | Ball sequences, scoreboard (runs/wickets/overs/RR) | ✓ |
| M3 | WebSocket fan-out < 1 s; reconnect replay via `?since` | ✓ |
| M4 | Predictions locked at over start, scored after, leaderboard | ✓ |
| M5 | Fan chat, rate limit (5/10 s), AI moderation (HTTP 422) | ✓ |
| M6 | AI commentary per ball (non-blocking); grounded Ask the Match | ✓ |
| M7 | Mobile-first UI, loading/error/empty states, keyboard/ARIA | ✓ |
| G1 | Redis pub/sub for multi-instance WebSocket scale | ✓ |
| G2 | AI innings summary with 3 highlights | ✓ |
| Bonus | PWA + service worker + offline scorecard | ✓ |
| Bonus | Push notifications for wickets (SW) | ✓ |

---

## Running Tests

```bash
cd server
npm test        # 31 contract + unit tests
```

Tests mock DB and all external services — no live Postgres or Redis needed.
