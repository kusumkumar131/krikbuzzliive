# Krikbuzz Live — System Architecture

This document describes the architecture, data model, real-time delivery pipeline, AI grounding strategy, frontend design system, security controls, and scaling plan for **Krikbuzz Live**.

---

## 1. High-Level System Overview

Krikbuzz Live is a monorepo composed of a React/Vite frontend (`client/`) and an ES-module Node.js backend (`server/`) backed by **PostgreSQL 16** (source of truth), **Redis 7** (pub/sub fan-out and distributed rate limiting), and **Google Gemini** (`@google/genai`) with deterministic fallbacks when `GEMINI_API_KEY` is unset.

```mermaid
flowchart LR
    Client["React Client (Vite + Tailwind)"]
    API["Express REST API (:4000)"]
    WS["WebSocket Gateway (/ws)"]
    Sim["Ball Simulator (3s interval)"]
    PG["PostgreSQL 16 (Source of Truth)"]
    Redis["Redis 7 (Pub/Sub + Rate Limits)"]
    Gemini["Google Gemini (@google/genai)"]

    Client -->|"REST + Bearer JWT"| API
    Client <-->|"WS ?matchId&since"| WS
    Sim -->|"TX: FOR UPDATE + INSERT"| PG
    Sim -->|"Immediate PUBLISH (<50ms)"| Redis
    Sim -.->|"Async fire-and-forget"| Gemini
    Gemini -.->|"UPDATE commentary"| PG
    Gemini -.->|"PUBLISH commentary"| Redis
    API --> PG
    API --> Redis
    API -.->|"Moderation / Grounded Q&A"| Gemini
    Redis -->|"pSubscribe match:*"| WS
```

### Repository Structure

| Path | Responsibility |
|---|---|
| `docker-compose.yml` | Local PostgreSQL 16 and Redis 7 containers with healthchecks and volumes |
| `server/db/schema.sql` | Relational schema, check/unique constraints, and indexes |
| `server/db/seed.js` | Idempotent schema runner + seeds `admin`, demo `fan`, and match `demo` |
| `server/src/index.js` | HTTP server, Express middleware, WebSocket attachment, graceful shutdown |
| `server/src/config.js` | Centralized environment configuration |
| `server/src/db.js` | `pg.Pool` (max 20) and `withTransaction` helper |
| `server/src/redis.js` | Separate `redisPub` & `redisSub` clients + sliding-window chat rate limiter |
| `server/src/middleware/auth.js` | JWT signing, `requireAuth`, and `requireAdmin` middleware |
| `server/src/routes/auth.js` | `/api/auth/signup` and `/api/auth/login` |
| `server/src/routes/matches.js` | Matches, balls, snapshot, predictions, leaderboard, chat, ask, simulate |
| `server/src/services/matchStats.js` | SQL aggregations for scorecard, batters, bowlers, and bucket scoring |
| `server/src/services/simulator.js` | Serialized T20 ball simulator, prediction auto-scorer, async commentary |
| `server/src/services/ai.js` | Gemini commentary, moderation, grounded Q&A, and deterministic fallbacks |
| `server/src/ws/socketServer.js` | Native `ws` server with zero-gap catch-up replay and heartbeat cleanup |
| `server/tests/contract.test.js` | End-to-end REST & WebSocket contract test suite (15 checks) |
| `client/src/App.jsx` | Shell, navigation (`Dashboard`, `Live Matches`, `AI Insights`), theme state |
| `client/src/hooks/useMatchSocket.js` | Resilient auto-reconnecting WS hook with `seq` deduplication |
| `client/src/utils/cricket.js` | Pure client analytics (scorecards, overs, FOW, RRR, run breakdown) |
| `client/src/components/` | Reusable dark/light-aware UI, charts, Match Centre, and Analyst panels |

---

## 2. Data Model (PostgreSQL)

All durable state lives in PostgreSQL (`server/db/schema.sql`). Strict constraints guarantee ordering, referential integrity, and idempotency.

```mermaid
erDiagram
    users ||--o{ predictions : submits
    users ||--o{ chat_messages : posts
    matches ||--o{ balls : records
    matches ||--o{ predictions : tracks
    matches ||--o{ chat_messages : hosts

    users {
        uuid id PK
        text email UK
        text password_hash
        text name
        text role "fan or admin"
        timestamptz created_at
    }
    matches {
        text id PK
        text title
        text team_a
        text team_b
        text status
        int current_innings
        int last_seq
    }
    balls {
        bigserial id PK
        text match_id FK
        int seq "UNIQUE per match_id"
        int innings
        int over_num "0-indexed"
        int ball_in_over "1..6 legal, NULL extra"
        text batter
        text bowler
        int runs_off_bat
        int extras
        text extra_type "wide, noball, or NULL"
        boolean is_wicket
        text wicket_type
        text commentary "nullable, async"
        timestamptz created_at
    }
    predictions {
        bigserial id PK
        text match_id FK
        uuid user_id FK
        int innings
        int over_num
        text bucket "0-5, 6-10, 11+"
        int points_awarded "nullable until over ends"
    }
    chat_messages {
        bigserial id PK
        text match_id FK
        uuid user_id FK
        text text
        timestamptz created_at
    }
```

### Key Indexes & Invariants

- `balls`: `UNIQUE (match_id, seq)` prevents duplicate or colliding sequence numbers; `idx_balls_match_seq` accelerates catch-up replays; `idx_balls_match_innings_over` accelerates over-start locking checks and over-end run sums.
- `predictions`: `UNIQUE (match_id, user_id, innings, over_num)` prevents duplicate picks per user per over; `CHECK (bucket IN ('0-5', '6-10', '11+'))` enforces valid buckets at the storage layer.
- `chat_messages`: `idx_chat_messages_match_created` supports fast reverse-chronological history loads.
- `ball_in_over`: `NULL` for wides and no-balls, `1..6` for legal deliveries. Only legal deliveries advance the over counter or trigger over completion.

---

## 3. Real-Time Pipeline & Missed-Ball Replay

### Monotonic Delivery & Async Commentary Flow

Each match uses a serialized in-memory promise queue (`matchQueues`) plus row-level Postgres locking (`SELECT ... FROM matches WHERE id = $1 FOR UPDATE`) so interval ticks and manual admin triggers never race.

```mermaid
sequenceDiagram
    participant Sim as Simulator / Admin
    participant PG as PostgreSQL
    participant Redis as Redis Pub/Sub
    participant WS as WS Gateways
    participant AI as Gemini Commentary
    participant UI as Connected Clients

    Sim->>PG: BEGIN, SELECT match FOR UPDATE
    Sim->>PG: INSERT ball (seq = last_seq + 1)
    opt 6th legal ball of over
        Sim->>PG: SUM over runs & UPDATE predictions.points_awarded
    end
    Sim->>PG: UPDATE matches.last_seq (and current_innings if complete)
    Sim->>PG: COMMIT
    Sim->>Redis: PUBLISH match:id { type: "ball", seq, ... }
    Redis-->>WS: pSubscribe match:* fan-out
    WS-->>UI: Push ball immediately (<50ms)
    opt Over complete
        Sim->>Redis: PUBLISH match:id { type: "leaderboard", ... }
        Redis-->>WS: Fan-out refresh signal
    end
    Sim-)AI: generateCommentaryAsync(ball) via setImmediate
    AI-->>PG: UPDATE balls SET commentary WHERE match_id, seq
    AI-->>Redis: PUBLISH match:id { type: "commentary", seq, commentary }
    Redis-->>WS: Fan-out commentary patch
    WS-->>UI: Merge commentary into ball card by seq
```

Innings rollover happens cleanly without deleting historical rows or resetting `last_seq`: odd innings assign `team_a` batting vs `team_b` bowling, and even innings swap sides when wickets reach `10` or legal balls reach `120` (20 overs). On server restart, `reconstructInningsState()` replays the current innings' balls from Postgres to recover exact striker, non-striker, bowler, wickets, and legal ball count.

### Zero-Gap, Zero-Duplicate WebSocket Catch-Up Replay

Every client connects to `/ws?matchId=<id>&since=<seq>`:

1. **Buffer immediately:** The socket is added to `matchClients.get(matchId)` with `replaying = true` and an empty `buffer`. Live Redis pub/sub messages arriving during database replay are queued into `buffer` instead of sent out of order.
2. **Replay from Postgres:** Query `SELECT ... FROM balls WHERE match_id = $1 AND seq > $2 ORDER BY seq ASC`. Send each row as `{ type: "ball", ... }` and advance `lastReplayedSeq`.
3. **Flush safely:** Set `client.lastSentSeq = lastReplayedSeq`, flip `replaying = false`, and flush `buffer`. Buffered `ball` messages are emitted **only if `payload.seq > client.lastSentSeq`**, advancing `lastSentSeq`. Non-ball events (`commentary`, `chat`, `leaderboard`, `innings_complete`) are forwarded idempotently.
4. **Emit sync marker:** Send `{ type: "sync", matchId, lastReplayedSeq }` so the client exits loading state and confirms stream alignment.
5. **Heartbeat & client dedup:** Server pings every 30s to reap dead sockets. On the client, `useMatchSocket` tracks `lastSeqRef` and a `seenSeqsRef` `Set`, reconnects with exponential backoff passing `since=<lastSeqRef.current>`, and merges late `commentary` events into existing ball cards by `seq`.

### Multi-Instance Fan-Out

`server/src/redis.js` maintains **two** dedicated Redis clients (`redisPub` for commands/`PUBLISH` and `redisSub` for `pSubscribe('match:*')`). Any backend instance can accept a chat post, simulate a ball, or finish commentary generation and publish to `match:<matchId>`, fanning out to clients connected to every WS gateway node.

---

## 4. Prediction Game & Auto-Scoring

- **Submission (`POST /api/matches/:id/predictions`):** Requires JWT auth. Validates `bucket` (`0-5`, `6-10`, `11+`), positive integer `innings`, and non-negative integer `over` (`400` otherwise). Rejects with `409` if any ball for `(match_id, innings, over_num)` already exists (over locked) or if the user already submitted a pick for that over (`23505` unique violation).
- **Scoring (inside 6th legal ball transaction):**
  - Sums `runs_off_bat + extras` for the completed over.
  - Maps total to actual bucket: `0–5` → `0-5`, `6–10` → `6-10`, `>= 11` → `11+`.
  - Distance `|actualIdx - predictedIdx|`: `0` → **10 pts**, `1` → **3 pts**, `2` → **0 pts**.
- **Leaderboard (`GET /api/matches/:id/leaderboard`):** Aggregates `COALESCE(SUM(points_awarded), 0)` joined with `users`, sorted by `points DESC, name ASC` (limit 50).

---

## 5. AI Integration & Hallucination Guardrails

All Gemini calls live in `server/src/services/ai.js` using `@google/genai` (default `gemini-2.5-flash`). Every AI path has a safe, deterministic fallback when `GEMINI_API_KEY` is missing or errors.

| Feature | Input Sent to Gemini | Grounding / Safety Guardrail | Fallback (no key / error) |
|---|---|---|---|
| **Live Commentary** (`generateCommentaryAsync`) | Single delivery JSON only (`over`, `ball`, `batter`, `bowler`, `runs_off_bat`, `extras`, `extra_type`, `is_wicket`, `wicket_type`) | Runs off the hot path; max 20 words; forbidden from inventing venues, fielders, crowd details, or scores | Varied delivery-accurate broadcast templates |
| **Chat Moderation** (`moderateMessage`) | Raw fan chat text | Fast regex pre-filter runs first; Gemini (`temperature: 0`) must reply strictly `ALLOW` or `BLOCK` while permitting benign cricket slang | Regex blocklist for slurs, profanity, harassment, and threats |
| **Match Analyst Q&A** (`answerMatchQuestion`) | Only SQL-aggregated `getMatchSnapshot(matchId)` JSON + user question | Closed-world system prompt (`temperature: 0`); must reply `"I don't have enough data from this match to answer that."` when JSON cannot answer | Deterministic matcher over the exact SQL snapshot (top scorer, bowler, RR, score, wickets, extras, boundaries, last ball, named player lookup) |

---

## 6. Security & Abuse Controls

- **Authentication:** `bcrypt` password hashing (cost 10) + signed HS256 JWTs (`requireAuth`). Signup always forces `role = 'fan'` regardless of request body.
- **Role-Based Access Control:** `requireAdmin` strictly enforces `req.user.role === 'admin'` on `POST /api/matches/:id/simulate`, returning `403` for fans.
- **Chat Rate Limiting:** Sliding-window Redis Sorted Set (`ratelimit:chat:<userId>`, `ZREMRANGEBYSCORE` + `ZCARD` + `ZADD` + `PEXPIRE`) allows at most **5 messages per 10 seconds** per user, returning `429` with `Retry-After` (with in-memory fallback if Redis is transiently unavailable).
- **Input Validation:** Strict checks on email format, password length, message length (`<= 400`), question length (`<= 300`), prediction buckets, and non-negative integer `since` cursors. Parameterized SQL queries everywhere prevent SQL injection.
- **CORS & Body Size:** Configurable `CORS_ORIGIN` and `256kb` JSON payload cap.

---

## 7. Frontend Architecture & Design System

Built with **React 18**, **Vite 6**, **Tailwind CSS 3.4**, and **`lucide-react`** — zero chart libraries or heavy runtime dependencies.

- **Semantic Dual-Theme Token System:** `client/tailwind.config.js` maps `navy` and `teal` palettes to RGB CSS custom properties (`rgb(var(--color-...) / <alpha-value>)`) defined in `client/src/index.css` for both **Light** (`:root`, `#F1F5F9` canvas / `#FFFFFF` cards / `#0D9488` teal) and **Dark** (`.dark`, `#0B1220` canvas / `#101A2B` cards / `#2DD4BF` teal). An inline script in `client/index.html` applies the saved `krikbuzz_theme` before first paint to prevent theme flicker.
- **Responsive Layout:**
  - **Desktop (`>= lg`):** Balanced 12-column grid — `Scoreboard` full-width header hero, followed by `MatchCentre` (`col-span-8`) and sticky intelligence rail (`col-span-4`: `AIInsightsPanel`, `OverForecastPanel`, `MatchAnalyst`).
  - **Mobile (`< lg`):** CSS `order` prioritizes `Scoreboard` → `AIInsightsPanel` → `OverForecastPanel` → `MatchCentre` → `MatchAnalyst` with zero duplicate DOM or horizontal overflow.
- **Data Provenance & Honest States:** Displays actual `lastUpdatedAt` timestamp, stale-data warning (>12s or disconnected while live), `Simulated Data` badge for `demo`, explicit **Unavailable** state for ML Win Probability (no fabricated percentages), and conditional `RRR` / `Target` only when a prior innings exists in the stream.
- **Accessibility:** Semantic landmarks, `aria-live="polite"` on scoreboard and chat log, `role="tablist"` with Left/Right/Home/End keyboard navigation, `role="radiogroup"` on forecast buckets, `Escape` close on `AuthModal`, and WCAG-AA-tuned light/dark contrast overrides.

---

## 8. Scaling Bottlenecks at 100,000 Concurrent Fans

At 100k concurrent WebSocket subscribers, bottlenecks emerge in this order:

1. **Single-node WebSocket fan-out & serialization:** Calling `JSON.stringify` and `ws.send` per client inside one Node event loop exhausts CPU and memory.
   - *Mitigation:* Scale stateless WS gateway pods horizontally behind a load balancer using Redis `pSubscribe('match:*')` (already wired), serialize each event **once** per tick to a shared `Buffer`, and broadcast in chunked batches — or offload fan-out to `uWebSockets.js` / an edge pub/sub CDN.
2. **Reconnect thundering herd on PostgreSQL:** A brief mobile network blip reconnecting 50k clients simultaneously launches 50k `SELECT ... FROM balls WHERE seq > $1` queries, saturating the 20-connection `pg.Pool`.
   - *Mitigation:* Add jitter to client reconnect backoff, serve the hot tail of recent balls from a Redis Stream or capped Sorted Set keyed by `seq`, and place PgBouncer + read replicas in front of PostgreSQL.
3. **Per-row prediction scoring & leaderboard reads:** Updating 50k prediction rows individually inside the 6th-ball transaction slows down commits, and repeated `SUM` aggregations add read load.
   - *Mitigation:* Switch to a single set-based SQL `UPDATE predictions SET points_awarded = CASE ... END` (or async scoring worker) and maintain a live top-50 leaderboard cache in a Redis Sorted Set (`ZINCRBY`).
4. **LLM rate limits & moderation latency:** Calling Gemini synchronously on every chat message under heavy crowd load hits RPM limits and stalls HTTP responses.
   - *Mitigation:* Keep Redis rate limiting and local regex filtering ahead of Gemini, route borderline checks through a lightweight fast classifier or queue, and keep commentary strictly **one Gemini call per delivery** (shared by all 100k fans).

---

## 9. Known API Gaps (Current Scope)

The frontend intentionally reflects the exact backend contract without fabricating data. Features not yet backed by server endpoints include:

- ML **win probability**, **model confidence**, and **prediction timestamp** endpoint (Win Probability panel explicitly renders *Unavailable*).
- Token **streaming** (SSE/WS) for `POST /api/matches/:id/ask` (currently returns a single grounded JSON response).
- Seeded **`upcoming`** and **`completed`** match fixtures (directory renders honest empty states for those groups).
- Match metadata fields such as **`venue`**, **`toss`**, **`series`**, **`format`**, **`maiden_overs`**, and player avatars.
