# Krikbuzz Live

A production-ready, mobile-first real-time cricket match centre built with **Node.js (Express + native `ws`)**, **PostgreSQL**, **Redis Pub/Sub**, **React (Vite + Tailwind CSS)**, and **Google Gemini (`@google/genai`)**.

---

## Architecture Overview

```
krikbuzz-live/
├── docker-compose.yml        # PostgreSQL 16 + Redis 7 with healthchecks
├── package.json              # Convenience workspace scripts
├── server/
│   ├── db/
│   │   ├── schema.sql        # Tables, constraints & indexes
│   │   └── seed.js           # Seeds admin, demo fan & always-live "demo" match
│   ├── src/
│   │   ├── config.js         # Env configuration
│   │   ├── db.js             # pg Pool + transaction helper
│   │   ├── redis.js          # Pub/sub clients + sliding-window rate limiter
│   │   ├── middleware/auth.js# JWT requireAuth & requireAdmin
│   │   ├── routes/
│   │   │   ├── auth.js       # /api/auth/signup, /api/auth/login
│   │   │   └── matches.js    # Matches, balls, predictions, leaderboard, chat, ask, simulate
│   │   ├── services/
│   │   │   ├── ai.js         # Gemini commentary, moderation & grounded Q&A (+ fallbacks)
│   │   │   ├── matchStats.js # Exact SQL aggregations & bucket scoring
│   │   │   └── simulator.js  # Always-live T20 simulator + async commentary
│   │   ├── ws/socketServer.js# /ws?matchId=<id>&since=<seq> with zero-gap replay
│   │   └── index.js          # HTTP + WS server bootstrap & graceful shutdown
│   └── tests/
│       └── contract.test.js  # End-to-end REST & WS contract verification
└── client/
    ├── src/
    │   ├── api.js            # REST client with Bearer token handling
    │   ├── hooks/useMatchSocket.js # Resilient auto-reconnecting WS hook
    │   ├── utils/cricket.js  # Live scorecard derivation & outcome pills
    │   ├── components/       # Scoreboard, AuthModal, FeedTab, PredictTab, ChatTab, AskTab
    │   └── App.jsx           # Accessible mobile-first tabbed shell
```

---

## Quick Start

### 1. Start PostgreSQL & Redis
```bash
docker compose up -d
```

### 2. Configure environment variables
```bash
cp server/.env.example server/.env
# Optionally set GEMINI_API_KEY in server/.env for live Gemini AI commentary, moderation & Q&A.
# If left empty, deterministic grounded fallbacks automatically keep every feature working.
```

### 3. Install dependencies & seed the database
```bash
npm run install:all
npm run db:seed
```

Seeded accounts:
- **Admin:** `admin@krikbuzz.live` / `Admin@123`
- **Demo Fan:** `fan@krikbuzz.live` / `Fan@123`
- **Live Match ID:** `demo`

### 4. Run backend & frontend (two terminals)
```bash
# Terminal 1 (API + WebSocket + always-live simulator on :4000)
npm run dev:server

# Terminal 2 (Vite dev server on :5173 with /api and /ws proxy)
npm run dev:client
```

Open `http://localhost:5173` in your browser.

### 5. Run Contract Tests
With the server running:
```bash
npm run test:contract
```

---

## Environment Variables (`server/.env`)

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `4000` | HTTP & WebSocket server port |
| `CORS_ORIGIN` | `http://localhost:5173` | Allowed frontend origins (comma-separated) |
| `DATABASE_URL` | `postgres://krikbuzz:krikbuzz_dev@localhost:5432/krikbuzz` | PostgreSQL connection string |
| `REDIS_URL` | `redis://localhost:6379` | Redis URL for pub/sub fan-out & chat rate limiting |
| `JWT_SECRET` | `krikbuzz-live-dev-secret-change-in-production` | Secret used to sign Bearer JWTs |
| `JWT_EXPIRES_IN` | `7d` | Token lifetime |
| `GEMINI_API_KEY` | *(optional)* | Google Gemini API key (`@google/genai`) |
| `GEMINI_MODEL` | `gemini-2.5-flash` | Gemini model used for commentary, moderation & Q&A |
| `SIMULATOR_ENABLED` | `true` | Enable always-live ball simulator on startup |
| `SIMULATOR_MATCH_ID` | `demo` | Match ID driven by simulator |
| `SIMULATOR_INTERVAL_MS` | `3000` | Delay between simulated deliveries (ms) |

---

## REST & WebSocket Contract

- `GET /api/health` → `{ "status": "ok" }`
- `POST /api/auth/signup` `{ email, password, name }` → `201 { token, user }`
- `POST /api/auth/login` `{ email, password }` → `200 { token, user }`
- `GET /api/matches` → `{ matches }`
- `GET /api/matches/:id/balls?since=<seq>` → `{ balls }` (`seq > since ORDER BY seq ASC`)
- `WS /ws?matchId=<id>&since=<seq>` → Replays missed balls, then streams live `ball`, `commentary`, `chat`, and `leaderboard` events
- `POST /api/matches/:id/predictions` `{ innings, over, bucket }` *(auth)* → `201` (`400` bad bucket, `409` over started or duplicate)
- `GET /api/matches/:id/leaderboard` → `{ leaderboard: [{ id, name, points }] }`
- `POST /api/matches/:id/chat` `{ text }` *(auth)* → `201` (`429` >5 msgs/10s, `422` AI moderation block)
- `POST /api/matches/:id/ask` `{ question }` → `{ answer }` (strictly SQL-grounded)
- `POST /api/matches/:id/simulate` *(admin only)* → `201 { ball }` (`403` for fans)

---

## Engineering Walkthrough

### 1. How Missed-Ball Replay Works (Zero Gaps, Zero Duplicates)
Every ball gets a strictly increasing integer `seq` assigned inside a PostgreSQL transaction (`BEGIN` → `SELECT ... FOR UPDATE` on `matches` → increment `last_seq` → `INSERT INTO balls` → `COMMIT`). The `UNIQUE (match_id, seq)` constraint enforces strict ordering at the database level.

When a client connects or reconnects to `/ws?matchId=<id>&since=<seq>`:
1. The socket is immediately added to the match's subscriber set with `replaying = true` and an empty in-memory `buffer`. Any live Redis pub/sub events arriving while the database query runs are pushed into `buffer` instead of sent out of order.
2. Postgres is queried for all missed balls (`WHERE match_id = $1 AND seq > $2 ORDER BY seq ASC`). Each row is streamed to the socket while tracking `lastReplayedSeq`.
3. `replaying` flips to `false`, and `buffer` is flushed — emitting buffered `ball` events **only if `event.seq > lastReplayedSeq`** and advancing `lastSentSeq`.
4. Ongoing live broadcasts also skip any `ball` with `seq <= lastSentSeq`. On the frontend, `useMatchSocket` tracks `lastSeqRef` and deduplicates by `seq` via a `Set`, reconnecting with `since=<lastSeqRef.current>`.

Result: whether a mobile fan drops offline inside a tunnel or hits a server restart mid-over, they catch up cleanly with **zero gaps and zero duplicates**.

### 2. How AI Hallucination Is Prevented
- **SQL-first grounding for `/api/matches/:id/ask`:** Before Gemini is ever called, `getMatchSnapshot(matchId)` runs deterministic PostgreSQL aggregations for exact scorecard totals, batter stats, bowler stats, extras, boundaries, and recent balls.
- **Closed-world prompt:** Only that JSON snapshot is sent to Gemini (`temperature: 0`), with an explicit system rule forbidding invented names, numbers, venues, or external cricket history. If the snapshot cannot answer the question, the model must return the exact string: `"I don't have enough data from this match to answer that."`
- **Delivery-only commentary:** `generateCommentaryAsync(ball)` runs off the hot path after the ball is already published to Redis (`<50ms`), receiving only the single delivery JSON (batter, bowler, runs, extra_type, wicket_type). It never blocks live scores.
- **Strict binary moderation:** `moderateMessage(text)` forces a single-word `ALLOW`/`BLOCK` verdict (`temperature: 0`) backed by a fast regex pre-filter that catches severe abuse while sparing cricket slang.

### 3. What Breaks First at 100,000 Fans (and How to Scale It)
At 100,000 concurrent fans, the bottlenecks surface in this order:
1. **Single-node WebSocket memory & event-loop fan-out:** Sending JSON strings individually to 100k sockets inside one Node process saturates CPU (serialization + `ws.send` syscalls) and RAM. *Fix:* Run horizontally scaled WS gateway pods behind a load balancer using Redis `pSubscribe('match:*')` (already wired!), serialize each message **once** per tick to a shared `Buffer`, and broadcast via chunked batches or migrate the edge fan-out layer to `uWebSockets.js` / a CDN edge pub/sub (e.g., Cloudflare Durable Objects, Ably, or Pusher).
2. **Reconnect thundering herd against PostgreSQL:** If a brief network blip drops 50k clients simultaneously, 50k concurrent `SELECT * FROM balls WHERE seq > $1` replay queries will exhaust the 20-connection `pg.Pool`. *Fix:* Add jittered exponential backoff on client reconnects, cache the hot tail of recent balls in Redis (e.g., a Redis Stream or capped Sorted Set by `seq`), and route cold replays to Postgres read replicas behind PgBouncer.
3. **Simulator & leaderboard DB pressure:** Scoring predictions one `UPDATE` per row inside the ball transaction slows down if 50k users predicted the same over. *Fix:* Perform a single set-based SQL `UPDATE predictions SET points_awarded = CASE ... END WHERE ...` (or offload scoring to an async worker queue), and cache the top-50 leaderboard in a Redis Sorted Set (`ZINCRBY`) updated incrementally.
4. **LLM API rate limits & cost:** At 100k fans chatting heavily, calling Gemini synchronously on every chat message hits provider RPM/latency limits. *Fix:* Gate obvious spam/slurs with local rules + Redis rate limits first (already implemented), use a lightweight fast moderation model or queue non-urgent checks, and keep commentary strictly **one** Gemini call per ball (never per user!).
