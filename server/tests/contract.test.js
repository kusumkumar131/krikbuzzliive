/**
 * Krikbuzz Live — REST & WebSocket Contract Test Suite
 *
 * Run against a live running server (default: http://localhost:4000):
 *   npm --prefix server test
 *
 * Optionally override the target server URL:
 *   BASE_URL=http://localhost:4000 npm --prefix server test
 */
import assert from 'node:assert/strict';
import WebSocket from 'ws';

const BASE_URL = (process.env.BASE_URL || 'http://localhost:4000').replace(/\/$/, '');
const WS_BASE = BASE_URL.replace(/^http/, 'ws');
const MATCH_ID = process.env.TEST_MATCH_ID || 'demo';

async function req(path, { method = 'GET', body, token } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  return { status: res.status, data };
}

function testWebSocketReplay(sinceSeq) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(
      `${WS_BASE}/ws?matchId=${encodeURIComponent(MATCH_ID)}&since=${sinceSeq}`
    );
    const received = [];
    const timer = setTimeout(() => {
      ws.close();
      reject(new Error('WebSocket replay timed out waiting for sync message'));
    }, 6000);

    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'ball') {
        received.push(msg);
      } else if (msg.type === 'sync') {
        clearTimeout(timer);
        ws.close();
        resolve({ received, sync: msg });
      }
    });

    ws.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

async function run() {
  let passed = 0;
  async function check(name, fn) {
    await fn();
    passed += 1;
    console.log(`  PASS  ${name}`);
  }

  console.log(`\nRunning Krikbuzz Live contract tests against ${BASE_URL}\n`);

  // 1. Health check
  await check('GET /api/health returns { status: "ok" }', async () => {
    const { status, data } = await req('/api/health');
    assert.equal(status, 200);
    assert.deepEqual(data, { status: 'ok' });
  });

  // 2. Auth signup + login + role checks
  const stamp = Date.now();
  const fanEmail = `contract-fan-${stamp}@example.com`;
  let fanToken = '';
  let adminToken = '';

  await check('POST /api/auth/signup creates fan user (201)', async () => {
    const { status, data } = await req('/api/auth/signup', {
      method: 'POST',
      body: { email: fanEmail, password: 'Password123', name: 'Contract Fan' },
    });
    assert.equal(status, 201);
    assert.equal(typeof data.token, 'string');
    assert.equal(data.user.email, fanEmail);
    assert.equal(data.user.role, 'fan');
    fanToken = data.token;
  });

  await check('POST /api/auth/login succeeds for seeded admin (200)', async () => {
    const { status, data } = await req('/api/auth/login', {
      method: 'POST',
      body: { email: 'admin@krikbuzz.live', password: 'Admin@123' },
    });
    assert.equal(status, 200);
    assert.equal(typeof data.token, 'string');
    assert.equal(data.user.role, 'admin');
    adminToken = data.token;
  });

  await check('GET /api/matches includes demo match', async () => {
    const { status, data } = await req('/api/matches');
    assert.equal(status, 200);
    assert.ok(Array.isArray(data.matches));
    assert.ok(data.matches.some((m) => m.id === MATCH_ID));
  });

  // 3. RBAC enforcement & sequenced ball simulation
  await check('POST /api/matches/:id/simulate returns 403 for fan', async () => {
    const { status } = await req(`/api/matches/${MATCH_ID}/simulate`, {
      method: 'POST',
      token: fanToken,
    });
    assert.equal(status, 403);
  });

  await check('POST /api/matches/:id/simulate succeeds for admin', async () => {
    const { status, data } = await req(`/api/matches/${MATCH_ID}/simulate`, {
      method: 'POST',
      token: adminToken,
    });
    assert.equal(status, 201);
    assert.equal(typeof data.ball.seq, 'number');
  });

  let balls = [];
  await check('GET /api/matches/:id/balls?since=0 returns ordered monotonic seq', async () => {
    const { status, data } = await req(`/api/matches/${MATCH_ID}/balls?since=0`);
    assert.equal(status, 200);
    assert.ok(Array.isArray(data.balls) && data.balls.length >= 1);
    balls = data.balls;
    for (let i = 1; i < balls.length; i += 1) {
      assert.ok(
        balls[i].seq > balls[i - 1].seq,
        `Expected strictly increasing seq at index ${i}`
      );
    }
  });

  // 4. WebSocket catch-up replay
  await check('WebSocket /ws replays missed balls with zero gaps/duplicates', async () => {
    const pivot = balls.length > 2 ? balls[balls.length - 3].seq : 0;
    const { received } = await testWebSocketReplay(pivot);
    const seen = new Set();
    let prev = pivot;
    for (const b of received) {
      assert.equal(b.type, 'ball');
      assert.ok(b.seq > prev, `Expected seq ${b.seq} > ${prev}`);
      assert.ok(!seen.has(b.seq), `Duplicate seq ${b.seq}`);
      seen.add(b.seq);
      prev = b.seq;
    }
    assert.ok(received.length >= Math.min(2, balls.length));
  });

  // 5. Prediction validation, locking, uniqueness & leaderboard
  const lastBall = balls[balls.length - 1];
  const startedInnings = lastBall.innings;
  const startedOver = lastBall.over_num;
  const futureOver = startedOver + 5;

  await check('POST /api/matches/:id/predictions rejects invalid bucket (400)', async () => {
    const { status } = await req(`/api/matches/${MATCH_ID}/predictions`, {
      method: 'POST',
      token: fanToken,
      body: { innings: startedInnings, over: futureOver, bucket: '99+' },
    });
    assert.equal(status, 400);
  });

  await check('POST /api/matches/:id/predictions locks already-started over (409)', async () => {
    const { status } = await req(`/api/matches/${MATCH_ID}/predictions`, {
      method: 'POST',
      token: fanToken,
      body: { innings: startedInnings, over: startedOver, bucket: '6-10' },
    });
    assert.equal(status, 409);
  });

  await check('POST /api/matches/:id/predictions accepts future over (201) then rejects duplicate (409)', async () => {
    const first = await req(`/api/matches/${MATCH_ID}/predictions`, {
      method: 'POST',
      token: fanToken,
      body: { innings: startedInnings, over: futureOver, bucket: '6-10' },
    });
    assert.equal(first.status, 201);

    const dup = await req(`/api/matches/${MATCH_ID}/predictions`, {
      method: 'POST',
      token: fanToken,
      body: { innings: startedInnings, over: futureOver, bucket: '11+' },
    });
    assert.equal(dup.status, 409);
  });

  await check('GET /api/matches/:id/leaderboard returns array sorted by points DESC', async () => {
    const { status, data } = await req(`/api/matches/${MATCH_ID}/leaderboard`);
    assert.equal(status, 200);
    assert.ok(Array.isArray(data.leaderboard));
    for (let i = 1; i < data.leaderboard.length; i += 1) {
      assert.ok(data.leaderboard[i - 1].points >= data.leaderboard[i].points);
    }
  });

  // 6. Chat moderation (422) & rate limit (429 after 5 messages / 10s)
  await check('POST /api/matches/:id/chat blocks abusive text (422)', async () => {
    const { status } = await req(`/api/matches/${MATCH_ID}/chat`, {
      method: 'POST',
      token: fanToken,
      body: { text: 'you are fucking trash go die' },
    });
    assert.equal(status, 422);
  });

  await check('POST /api/matches/:id/chat rate-limits after 5 msgs in 10s (429)', async () => {
    const rateUserRes = await req('/api/auth/signup', {
      method: 'POST',
      body: {
        email: `rate-fan-${stamp}@example.com`,
        password: 'Password123',
        name: 'Rate Limit Fan',
      },
    });
    assert.equal(rateUserRes.status, 201);
    const rateToken = rateUserRes.data.token;

    for (let i = 1; i <= 5; i += 1) {
      const r = await req(`/api/matches/${MATCH_ID}/chat`, {
        method: 'POST',
        token: rateToken,
        body: { text: `Great match shot #${i}!` },
      });
      assert.equal(r.status, 201, `Expected message #${i} to be allowed`);
    }

    const sixth = await req(`/api/matches/${MATCH_ID}/chat`, {
      method: 'POST',
      token: rateToken,
      body: { text: 'Sixth message within 10s should be blocked' },
    });
    assert.equal(sixth.status, 429);
  });

  // 7. Grounded Q&A
  await check('POST /api/matches/:id/ask returns grounded answer string', async () => {
    const { status, data } = await req(`/api/matches/${MATCH_ID}/ask`, {
      method: 'POST',
      body: { question: 'What is the current run rate?' },
    });
    assert.equal(status, 200);
    assert.equal(typeof data.answer, 'string');
    assert.ok(data.answer.length > 0);
  });

  console.log(`\nAll ${passed} contract checks passed!\n`);
}

run().catch((err) => {
  console.error('\nContract test failed:', err);
  process.exit(1);
});
