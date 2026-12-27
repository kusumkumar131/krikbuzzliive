import { config } from '../config.js';
import { pool, withTransaction } from '../db.js';
import { publishMatchEvent } from '../redis.js';
import { generateCommentary } from './ai.js';
import {
  calculatePredictionPoints,
  getBucketForRuns,
} from './matchStats.js';

const SQUADS = {
  India: {
    batters: [
      'Rohit Sharma',
      'Yashasvi Jaiswal',
      'Virat Kohli',
      'Suryakumar Yadav',
      'Rishabh Pant',
      'Hardik Pandya',
      'Ravindra Jadeja',
      'Axar Patel',
      'Kuldeep Yadav',
      'Jasprit Bumrah',
      'Arshdeep Singh',
    ],
    bowlers: [
      'Jasprit Bumrah',
      'Arshdeep Singh',
      'Hardik Pandya',
      'Kuldeep Yadav',
      'Ravindra Jadeja',
      'Axar Patel',
    ],
  },
  Australia: {
    batters: [
      'Travis Head',
      'Mitchell Marsh',
      'Glenn Maxwell',
      'Josh Inglis',
      'Marcus Stoinis',
      'Tim David',
      'Matthew Wade',
      'Pat Cummins',
      'Mitchell Starc',
      'Adam Zampa',
      'Josh Hazlewood',
    ],
    bowlers: [
      'Mitchell Starc',
      'Josh Hazlewood',
      'Pat Cummins',
      'Adam Zampa',
      'Glenn Maxwell',
      'Marcus Stoinis',
    ],
  },
};

const WICKET_TYPES = ['caught', 'bowled', 'lbw', 'stumped', 'caught & bowled'];

function getSquadForTeam(teamName, fallbackKey) {
  if (SQUADS[teamName]) return SQUADS[teamName];
  return SQUADS[fallbackKey];
}

function reconstructInningsState(balls, battingSquad, bowlingSquad) {
  let striker = battingSquad.batters[0];
  let nonStriker = battingSquad.batters[1];
  let nextBatterIdx = 2;
  let legalBalls = 0;
  let wickets = 0;
  let prevOverBowler = null;
  let currentOverBowler = null;
  let lastOverNum = -1;

  for (const ball of balls) {
    if (ball.over_num !== lastOverNum) {
      prevOverBowler = currentOverBowler;
      currentOverBowler = ball.bowler;
      lastOverNum = ball.over_num;
    }

    if (ball.is_wicket) {
      wickets += 1;
      if (nextBatterIdx < battingSquad.batters.length) {
        striker = battingSquad.batters[nextBatterIdx++];
      }
    } else if (ball.runs_off_bat % 2 === 1) {
      [striker, nonStriker] = [nonStriker, striker];
    }

    if (ball.extra_type === null) {
      legalBalls += 1;
      if (ball.ball_in_over === 6) {
        [striker, nonStriker] = [nonStriker, striker];
      }
    }
  }

  const overNum = Math.floor(legalBalls / 6);
  const legalBallsInOver = legalBalls % 6;

  let bowler;
  if (legalBallsInOver > 0 && currentOverBowler) {
    bowler = currentOverBowler;
  } else {
    const candidates = bowlingSquad.bowlers.filter((b) => b !== prevOverBowler);
    bowler = candidates[overNum % candidates.length] || bowlingSquad.bowlers[0];
  }

  return {
    striker,
    nonStriker,
    batter: striker,
    bowler,
    legalBalls,
    wickets,
    overNum,
    legalBallsInOver,
  };
}

function rollDeliveryOutcome(overNum) {
  // Slightly more aggressive batting in powerplay (0..5) and death overs (15..19)
  const isAggressive = overNum < 6 || overNum >= 15;
  const r = Math.random();

  if (r < 0.045) {
    return {
      runs_off_bat: 0,
      extras: 1,
      extra_type: 'wide',
      is_wicket: false,
      wicket_type: null,
    };
  }
  if (r < 0.06) {
    const batRuns = Math.random() < 0.4 ? 1 : Math.random() < 0.7 ? 4 : 0;
    return {
      runs_off_bat: batRuns,
      extras: 1,
      extra_type: 'noball',
      is_wicket: false,
      wicket_type: null,
    };
  }
  if (r < (isAggressive ? 0.12 : 0.105)) {
    const wicketType =
      WICKET_TYPES[Math.floor(Math.random() * WICKET_TYPES.length)];
    return {
      runs_off_bat: 0,
      extras: 0,
      extra_type: null,
      is_wicket: true,
      wicket_type: wicketType,
    };
  }

  const dist = Math.random();
  if (isAggressive) {
    if (dist < 0.24) return { runs_off_bat: 0, extras: 0, extra_type: null, is_wicket: false, wicket_type: null };
    if (dist < 0.56) return { runs_off_bat: 1, extras: 0, extra_type: null, is_wicket: false, wicket_type: null };
    if (dist < 0.69) return { runs_off_bat: 2, extras: 0, extra_type: null, is_wicket: false, wicket_type: null };
    if (dist < 0.71) return { runs_off_bat: 3, extras: 0, extra_type: null, is_wicket: false, wicket_type: null };
    if (dist < 0.88) return { runs_off_bat: 4, extras: 0, extra_type: null, is_wicket: false, wicket_type: null };
    return { runs_off_bat: 6, extras: 0, extra_type: null, is_wicket: false, wicket_type: null };
  }

  if (dist < 0.30) return { runs_off_bat: 0, extras: 0, extra_type: null, is_wicket: false, wicket_type: null };
  if (dist < 0.68) return { runs_off_bat: 1, extras: 0, extra_type: null, is_wicket: false, wicket_type: null };
  if (dist < 0.81) return { runs_off_bat: 2, extras: 0, extra_type: null, is_wicket: false, wicket_type: null };
  if (dist < 0.83) return { runs_off_bat: 3, extras: 0, extra_type: null, is_wicket: false, wicket_type: null };
  if (dist < 0.94) return { runs_off_bat: 4, extras: 0, extra_type: null, is_wicket: false, wicket_type: null };
  return { runs_off_bat: 6, extras: 0, extra_type: null, is_wicket: false, wicket_type: null };
}

/**
 * Generates punchy commentary strictly from the delivery JSON in the background,
 * persists it to Postgres, and broadcasts `{ type: "commentary", seq, commentary }`.
 */
export async function generateCommentaryAsync(ball) {
  try {
    const commentary = await generateCommentary(ball);
    if (!commentary) return;

    await pool.query(
      `UPDATE balls
       SET commentary = $1
       WHERE match_id = $2 AND seq = $3`,
      [commentary, ball.match_id, ball.seq]
    );

    await publishMatchEvent(ball.match_id, {
      type: 'commentary',
      seq: ball.seq,
      commentary,
    });
  } catch (err) {
    console.error(
      `[commentary] Failed for match=${ball.match_id} seq=${ball.seq}:`,
      err.message
    );
  }
}

// Per-match promise queue to serialize manual + interval triggers cleanly
const matchQueues = new Map();

function enqueueForMatch(matchId, task) {
  const previous = matchQueues.get(matchId) || Promise.resolve();
  const next = previous.catch(() => {}).then(task);
  matchQueues.set(matchId, next);
  next.finally(() => {
    if (matchQueues.get(matchId) === next) {
      matchQueues.delete(matchId);
    }
  });
  return next;
}

/**
 * Generates, persists (inside a Postgres transaction incrementing last_seq),
 * auto-scores predictions on over completion, publishes the ball immediately
 * to Redis (<50ms), and triggers async Gemini commentary in the background.
 */
export function simulateNextBall(matchId) {
  return enqueueForMatch(matchId, async () => {
    const txResult = await withTransaction(async (client) => {
      const matchRes = await client.query(
        `SELECT id, title, team_a, team_b, status, current_innings, last_seq
         FROM matches
         WHERE id = $1
         FOR UPDATE`,
        [matchId]
      );

      if (matchRes.rowCount === 0) {
        return null;
      }

      const match = matchRes.rows[0];
      const innings = match.current_innings;
      const isOdd = innings % 2 === 1;
      const battingSquad = getSquadForTeam(
        isOdd ? match.team_a : match.team_b,
        isOdd ? 'India' : 'Australia'
      );
      const bowlingSquad = getSquadForTeam(
        isOdd ? match.team_b : match.team_a,
        isOdd ? 'Australia' : 'India'
      );

      const ballsRes = await client.query(
        `SELECT over_num, ball_in_over, batter, bowler, runs_off_bat, extra_type, is_wicket
         FROM balls
         WHERE match_id = $1 AND innings = $2
         ORDER BY seq ASC`,
        [matchId, innings]
      );

      const state = reconstructInningsState(
        ballsRes.rows,
        battingSquad,
        bowlingSquad
      );

      const outcome = rollDeliveryOutcome(state.overNum);
      const isLegal = outcome.extra_type === null;
      const ballInOver = isLegal ? state.legalBallsInOver + 1 : null;
      const nextSeq = match.last_seq + 1;

      const insertRes = await client.query(
        `INSERT INTO balls (
           match_id, seq, innings, over_num, ball_in_over,
           batter, bowler, runs_off_bat, extras, extra_type,
           is_wicket, wicket_type, commentary
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NULL)
         RETURNING id, match_id, seq, innings, over_num, ball_in_over,
                   batter, bowler, runs_off_bat, extras, extra_type,
                   is_wicket, wicket_type, commentary, created_at`,
        [
          matchId,
          nextSeq,
          innings,
          state.overNum,
          ballInOver,
          state.batter,
          state.bowler,
          outcome.runs_off_bat,
          outcome.extras,
          outcome.extra_type,
          outcome.is_wicket,
          outcome.wicket_type,
        ]
      );

      const ball = insertRes.rows[0];
      let overScoredInfo = null;

      // Auto-score predictions when the 6th legal ball of the over lands
      if (ballInOver === 6) {
        const sumRes = await client.query(
          `SELECT COALESCE(SUM(runs_off_bat + extras), 0)::int AS total_runs
           FROM balls
           WHERE match_id = $1 AND innings = $2 AND over_num = $3`,
          [matchId, innings, state.overNum]
        );
        const totalRuns = sumRes.rows[0].total_runs;
        const actualBucket = getBucketForRuns(totalRuns);

        const predsRes = await client.query(
          `SELECT id, bucket
           FROM predictions
           WHERE match_id = $1 AND innings = $2 AND over_num = $3 AND points_awarded IS NULL`,
          [matchId, innings, state.overNum]
        );

        for (const pred of predsRes.rows) {
          const pts = calculatePredictionPoints(pred.bucket, totalRuns);
          await client.query(
            `UPDATE predictions SET points_awarded = $1 WHERE id = $2`,
            [pts, pred.id]
          );
        }

        overScoredInfo = {
          innings,
          over_num: state.overNum,
          total_runs: totalRuns,
          actual_bucket: actualBucket,
          scored_count: predsRes.rowCount,
        };
      }

      // Advance innings cleanly after 10 wickets or 20 overs (120 legal balls)
      const totalLegalAfter = state.legalBalls + (isLegal ? 1 : 0);
      const totalWicketsAfter = state.wickets + (outcome.is_wicket ? 1 : 0);
      const inningsComplete = totalWicketsAfter >= 10 || totalLegalAfter >= 120;
      const nextInnings = inningsComplete ? innings + 1 : innings;

      await client.query(
        `UPDATE matches
         SET last_seq = $1, current_innings = $2
         WHERE id = $3`,
        [nextSeq, nextInnings, matchId]
      );

      return {
        ball,
        overScoredInfo,
        inningsComplete,
        nextInnings,
      };
    });

    if (!txResult) return null;

    const { ball, overScoredInfo, inningsComplete, nextInnings } = txResult;

    // Publish ball immediately to Redis pub/sub (<50ms), never waiting for Gemini
    await publishMatchEvent(matchId, {
      type: 'ball',
      ...ball,
    });

    if (overScoredInfo) {
      await publishMatchEvent(matchId, {
        type: 'leaderboard',
        match_id: matchId,
        ...overScoredInfo,
      });
    }

    if (inningsComplete) {
      await publishMatchEvent(matchId, {
        type: 'innings_complete',
        match_id: matchId,
        completed_innings: ball.innings,
        next_innings: nextInnings,
      });
    }

    // Fire-and-forget async AI commentary line
    setImmediate(() => {
      void generateCommentaryAsync(ball);
    });

    return ball;
  });
}

let simulatorTimer = null;

export function startSimulator() {
  if (!config.simulatorEnabled) {
    console.log('[simulator] Disabled via SIMULATOR_ENABLED=false');
    return;
  }

  const matchId = config.simulatorMatchId;
  const intervalMs = config.simulatorIntervalMs;

  console.log(
    `[simulator] Starting always-live simulator for match="${matchId}" every ${intervalMs}ms`
  );

  let tickRunning = false;
  simulatorTimer = setInterval(async () => {
    if (tickRunning) return;
    tickRunning = true;
    try {
      const ball = await simulateNextBall(matchId);
      if (!ball) {
        console.warn(`[simulator] Match "${matchId}" not found; waiting for seed.`);
      }
    } catch (err) {
      console.error('[simulator] Tick error:', err.message);
    } finally {
      tickRunning = false;
    }
  }, intervalMs);
}

export function stopSimulator() {
  if (simulatorTimer) {
    clearInterval(simulatorTimer);
    simulatorTimer = null;
    console.log('[simulator] Stopped');
  }
}
