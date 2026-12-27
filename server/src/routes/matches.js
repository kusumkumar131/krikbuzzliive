import { Router } from 'express';
import { pool } from '../db.js';
import { requireAuth, requireAdmin } from '../middleware/auth.js';
import { checkChatRateLimit, publishMatchEvent } from '../redis.js';
import { moderateMessage, answerMatchQuestion } from '../services/ai.js';
import { VALID_BUCKETS, getMatchSnapshot } from '../services/matchStats.js';
import { simulateNextBall } from '../services/simulator.js';

const router = Router();

async function ensureMatchExists(matchId) {
  const res = await pool.query('SELECT id FROM matches WHERE id = $1', [matchId]);
  return res.rowCount > 0;
}

// GET /api/matches
router.get('/', async (_req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT id, title, team_a, team_b, status, current_innings, last_seq
       FROM matches
       ORDER BY id ASC`
    );
    return res.json({ matches: result.rows });
  } catch (err) {
    return next(err);
  }
});

// GET /api/matches/:id/balls?since=<seq>
router.get('/:id/balls', async (req, res, next) => {
  try {
    const matchId = req.params.id;
    const exists = await ensureMatchExists(matchId);
    if (!exists) {
      return res.status(404).json({ error: 'Match not found' });
    }

    const rawSince = req.query.since;
    let since = 0;
    if (rawSince !== undefined && rawSince !== '') {
      const parsed = Number(rawSince);
      if (!Number.isInteger(parsed) || parsed < 0) {
        return res.status(400).json({ error: 'Query param "since" must be a non-negative integer' });
      }
      since = parsed;
    }

    const result = await pool.query(
      `SELECT id, match_id, seq, innings, over_num, ball_in_over, batter, bowler,
              runs_off_bat, extras, extra_type, is_wicket, wicket_type, commentary, created_at
       FROM balls
       WHERE match_id = $1 AND seq > $2
       ORDER BY seq ASC`,
      [matchId, since]
    );

    return res.json({ balls: result.rows });
  } catch (err) {
    return next(err);
  }
});

// GET /api/matches/:id/snapshot (helper for UI scorecard & stats)
router.get('/:id/snapshot', async (req, res, next) => {
  try {
    const snapshot = await getMatchSnapshot(req.params.id);
    if (!snapshot) {
      return res.status(404).json({ error: 'Match not found' });
    }
    return res.json(snapshot);
  } catch (err) {
    return next(err);
  }
});

// GET /api/matches/:id/predictions/me (auth required)
router.get('/:id/predictions/me', requireAuth, async (req, res, next) => {
  try {
    const matchId = req.params.id;
    const result = await pool.query(
      `SELECT id, match_id, innings, over_num, bucket, points_awarded
       FROM predictions
       WHERE match_id = $1 AND user_id = $2
       ORDER BY innings DESC, over_num DESC
       LIMIT 30`,
      [matchId, req.user.id]
    );
    return res.json({ predictions: result.rows });
  } catch (err) {
    return next(err);
  }
});

// POST /api/matches/:id/predictions
router.post('/:id/predictions', requireAuth, async (req, res, next) => {
  try {
    const matchId = req.params.id;
    const { innings, over, bucket } = req.body || {};

    if (!VALID_BUCKETS.includes(bucket)) {
      return res
        .status(400)
        .json({ error: 'Invalid bucket. Must be one of: 0-5, 6-10, 11+' });
    }

    if (!Number.isInteger(innings) || innings < 1) {
      return res.status(400).json({ error: 'innings must be a positive integer' });
    }

    if (!Number.isInteger(over) || over < 0) {
      return res.status(400).json({ error: 'over must be a non-negative integer' });
    }

    const exists = await ensureMatchExists(matchId);
    if (!exists) {
      return res.status(404).json({ error: 'Match not found' });
    }

    // Reject with 409 if any ball for (match_id, innings, over) already exists
    const startedRes = await pool.query(
      `SELECT 1 FROM balls
       WHERE match_id = $1 AND innings = $2 AND over_num = $3
       LIMIT 1`,
      [matchId, innings, over]
    );
    if (startedRes.rowCount > 0) {
      return res.status(409).json({
        error: `Over ${over + 1} (index ${over}) of innings ${innings} has already started and predictions are locked`,
      });
    }

    const insertRes = await pool.query(
      `INSERT INTO predictions (match_id, user_id, innings, over_num, bucket)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, match_id, user_id, innings, over_num, bucket, points_awarded`,
      [matchId, req.user.id, innings, over, bucket]
    );

    return res.status(201).json({ prediction: insertRes.rows[0] });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({
        error: 'You have already submitted a prediction for this over',
      });
    }
    return next(err);
  }
});

// GET /api/matches/:id/leaderboard
router.get('/:id/leaderboard', async (req, res, next) => {
  try {
    const matchId = req.params.id;
    const exists = await ensureMatchExists(matchId);
    if (!exists) {
      return res.status(404).json({ error: 'Match not found' });
    }

    const result = await pool.query(
      `SELECT u.id, u.name, COALESCE(SUM(p.points_awarded), 0)::int AS points
       FROM predictions p
       INNER JOIN users u ON u.id = p.user_id
       WHERE p.match_id = $1
       GROUP BY u.id, u.name
       ORDER BY points DESC, u.name ASC
       LIMIT 50`,
      [matchId]
    );

    return res.json({ leaderboard: result.rows });
  } catch (err) {
    return next(err);
  }
});

// GET /api/matches/:id/chat (recent chat history)
router.get('/:id/chat', async (req, res, next) => {
  try {
    const matchId = req.params.id;
    const exists = await ensureMatchExists(matchId);
    if (!exists) {
      return res.status(404).json({ error: 'Match not found' });
    }

    const result = await pool.query(
      `SELECT c.id, c.match_id, c.user_id, u.name AS user_name, u.role AS user_role,
              c.text, c.created_at
       FROM chat_messages c
       INNER JOIN users u ON u.id = c.user_id
       WHERE c.match_id = $1
       ORDER BY c.created_at DESC
       LIMIT 50`,
      [matchId]
    );

    return res.json({ messages: result.rows.reverse() });
  } catch (err) {
    return next(err);
  }
});

// POST /api/matches/:id/chat
router.post('/:id/chat', requireAuth, async (req, res, next) => {
  try {
    const matchId = req.params.id;
    const rawText = req.body?.text;
    const text = typeof rawText === 'string' ? rawText.trim() : '';

    if (!text) {
      return res.status(400).json({ error: 'Message text is required' });
    }
    if (text.length > 400) {
      return res.status(400).json({ error: 'Message must be 400 characters or fewer' });
    }

    const exists = await ensureMatchExists(matchId);
    if (!exists) {
      return res.status(404).json({ error: 'Match not found' });
    }

    // Rate limit: max 5 messages per 10 seconds per user
    const rateLimit = await checkChatRateLimit(req.user.id, 5, 10000);
    if (!rateLimit.allowed) {
      res.set('Retry-After', String(rateLimit.retryAfterSec));
      return res.status(429).json({
        error: `Rate limit exceeded: max 5 messages per 10 seconds. Try again in ${rateLimit.retryAfterSec}s.`,
        retryAfterSec: rateLimit.retryAfterSec,
      });
    }

    // AI moderation via Gemini API (with regex fallback)
    const verdict = await moderateMessage(text);
    if (verdict === 'BLOCK') {
      return res.status(422).json({
        error: 'Message blocked by moderation policy (abuse, hate speech, or harassment detected).',
      });
    }

    const insertRes = await pool.query(
      `INSERT INTO chat_messages (match_id, user_id, text)
       VALUES ($1, $2, $3)
       RETURNING id, match_id, user_id, text, created_at`,
      [matchId, req.user.id, text]
    );

    const message = {
      ...insertRes.rows[0],
      user_name: req.user.name,
      user_role: req.user.role,
    };

    await publishMatchEvent(matchId, {
      type: 'chat',
      message,
    });

    return res.status(201).json({ message });
  } catch (err) {
    return next(err);
  }
});

// POST /api/matches/:id/ask (grounded Q&A)
router.post('/:id/ask', async (req, res, next) => {
  try {
    const matchId = req.params.id;
    const rawQuestion = req.body?.question;
    const question = typeof rawQuestion === 'string' ? rawQuestion.trim() : '';

    if (!question) {
      return res.status(400).json({ error: 'Question is required' });
    }
    if (question.length > 300) {
      return res.status(400).json({ error: 'Question must be 300 characters or fewer' });
    }

    const snapshot = await getMatchSnapshot(matchId);
    if (!snapshot) {
      return res.status(404).json({ error: 'Match not found' });
    }

    const answer = await answerMatchQuestion(question, snapshot);
    return res.json({ answer });
  } catch (err) {
    return next(err);
  }
});

// POST /api/matches/:id/simulate (admin only)
router.post('/:id/simulate', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const matchId = req.params.id;
    const ball = await simulateNextBall(matchId);
    if (!ball) {
      return res.status(404).json({ error: 'Match not found' });
    }
    return res.status(201).json({ ball });
  } catch (err) {
    return next(err);
  }
});

export default router;
