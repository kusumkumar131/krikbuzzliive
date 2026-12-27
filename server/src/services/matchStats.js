import { pool } from '../db.js';

export const VALID_BUCKETS = ['0-5', '6-10', '11+'];

const BUCKET_INDEX = {
  '0-5': 0,
  '6-10': 1,
  '11+': 2,
};

export function getBucketForRuns(runs) {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

export function calculatePredictionPoints(predictedBucket, actualRuns) {
  const actualBucket = getBucketForRuns(actualRuns);
  const diff = Math.abs(
    BUCKET_INDEX[predictedBucket] - BUCKET_INDEX[actualBucket]
  );
  if (diff === 0) return 10;
  if (diff === 1) return 3;
  return 0;
}

export function formatOvers(legalBalls) {
  const completeOvers = Math.floor(legalBalls / 6);
  const balls = legalBalls % 6;
  return `${completeOvers}.${balls}`;
}

export function computeRunRate(runs, legalBalls) {
  if (legalBalls <= 0) return 0;
  return Number(((runs / legalBalls) * 6).toFixed(2));
}

export function getBattingAndBowlingTeams(match, innings) {
  const isOdd = innings % 2 === 1;
  return {
    battingTeam: isOdd ? match.team_a : match.team_b,
    bowlingTeam: isOdd ? match.team_b : match.team_a,
  };
}

/**
 * Run SQL aggregations to build a strictly grounded match snapshot
 * for the AI Q&A endpoint and scoreboard summary.
 */
export async function getMatchSnapshot(matchId) {
  const matchRes = await pool.query(
    `SELECT id, title, team_a, team_b, status, current_innings, last_seq
     FROM matches
     WHERE id = $1`,
    [matchId]
  );

  if (matchRes.rowCount === 0) {
    return null;
  }

  const match = matchRes.rows[0];
  const currentInnings = match.current_innings;

  const [
    scorecardRes,
    inningsSummaryRes,
    batterRes,
    bowlerRes,
    recentBallsRes,
    overCountRes,
  ] = await Promise.all([
    pool.query(
      `SELECT
         COALESCE(SUM(runs_off_bat + extras), 0)::int AS total_runs,
         COALESCE(SUM(CASE WHEN is_wicket THEN 1 ELSE 0 END), 0)::int AS wickets,
         COALESCE(SUM(CASE WHEN extra_type IS NULL THEN 1 ELSE 0 END), 0)::int AS legal_balls,
         COALESCE(SUM(extras), 0)::int AS extras,
         COALESCE(SUM(CASE WHEN extra_type = 'wide' THEN 1 ELSE 0 END), 0)::int AS wides,
         COALESCE(SUM(CASE WHEN extra_type = 'noball' THEN 1 ELSE 0 END), 0)::int AS noballs,
         COALESCE(SUM(CASE WHEN runs_off_bat = 4 THEN 1 ELSE 0 END), 0)::int AS fours,
         COALESCE(SUM(CASE WHEN runs_off_bat = 6 THEN 1 ELSE 0 END), 0)::int AS sixes
       FROM balls
       WHERE match_id = $1 AND innings = $2`,
      [matchId, currentInnings]
    ),
    pool.query(
      `SELECT
         innings,
         COALESCE(SUM(runs_off_bat + extras), 0)::int AS total_runs,
         COALESCE(SUM(CASE WHEN is_wicket THEN 1 ELSE 0 END), 0)::int AS wickets,
         COALESCE(SUM(CASE WHEN extra_type IS NULL THEN 1 ELSE 0 END), 0)::int AS legal_balls
       FROM balls
       WHERE match_id = $1
       GROUP BY innings
       ORDER BY innings ASC`,
      [matchId]
    ),
    pool.query(
      `SELECT
         batter,
         COALESCE(SUM(runs_off_bat), 0)::int AS runs,
         COALESCE(SUM(CASE WHEN extra_type IS NULL OR extra_type = 'noball' THEN 1 ELSE 0 END), 0)::int AS balls_faced,
         COALESCE(SUM(CASE WHEN runs_off_bat = 4 THEN 1 ELSE 0 END), 0)::int AS fours,
         COALESCE(SUM(CASE WHEN runs_off_bat = 6 THEN 1 ELSE 0 END), 0)::int AS sixes,
         BOOL_OR(is_wicket) AS is_out,
         MAX(CASE WHEN is_wicket THEN wicket_type ELSE NULL END) AS wicket_type
       FROM balls
       WHERE match_id = $1 AND innings = $2
       GROUP BY batter
       ORDER BY runs DESC, balls_faced ASC, batter ASC`,
      [matchId, currentInnings]
    ),
    pool.query(
      `SELECT
         bowler,
         COALESCE(SUM(CASE WHEN extra_type IS NULL THEN 1 ELSE 0 END), 0)::int AS legal_balls,
         COALESCE(SUM(runs_off_bat + extras), 0)::int AS runs_conceded,
         COALESCE(SUM(CASE WHEN is_wicket AND COALESCE(wicket_type, '') <> 'run out' THEN 1 ELSE 0 END), 0)::int AS wickets,
         COALESCE(SUM(CASE WHEN extra_type = 'wide' THEN 1 ELSE 0 END), 0)::int AS wides,
         COALESCE(SUM(CASE WHEN extra_type = 'noball' THEN 1 ELSE 0 END), 0)::int AS noballs
       FROM balls
       WHERE match_id = $1 AND innings = $2
       GROUP BY bowler
       ORDER BY wickets DESC, runs_conceded ASC, bowler ASC`,
      [matchId, currentInnings]
    ),
    pool.query(
      `SELECT seq, innings, over_num, ball_in_over, batter, bowler, runs_off_bat, extras, extra_type, is_wicket, wicket_type
       FROM balls
       WHERE match_id = $1 AND innings = $2
       ORDER BY seq DESC
       LIMIT 10`,
      [matchId, currentInnings]
    ),
    pool.query(
      `SELECT MAX(over_num) AS max_over
       FROM balls
       WHERE match_id = $1 AND innings = $2`,
      [matchId, currentInnings]
    ),
  ]);

  const sc = scorecardRes.rows[0];
  const teams = getBattingAndBowlingTeams(match, currentInnings);
  const runRate = computeRunRate(sc.total_runs, sc.legal_balls);
  const overs = formatOvers(sc.legal_balls);

  const batters = batterRes.rows.map((b) => ({
    name: b.batter,
    runs: b.runs,
    balls: b.balls_faced,
    fours: b.fours,
    sixes: b.sixes,
    strike_rate:
      b.balls_faced > 0 ? Number(((b.runs / b.balls_faced) * 100).toFixed(2)) : 0,
    is_out: b.is_out,
    wicket_type: b.wicket_type || null,
  }));

  const bowlers = bowlerRes.rows.map((bw) => ({
    name: bw.bowler,
    overs: formatOvers(bw.legal_balls),
    legal_balls: bw.legal_balls,
    runs_conceded: bw.runs_conceded,
    wickets: bw.wickets,
    wides: bw.wides,
    noballs: bw.noballs,
    economy: computeRunRate(bw.runs_conceded, bw.legal_balls),
  }));

  const inningsSummaries = inningsSummaryRes.rows.map((inn) => {
    const t = getBattingAndBowlingTeams(match, inn.innings);
    return {
      innings: inn.innings,
      batting_team: t.battingTeam,
      bowling_team: t.bowlingTeam,
      runs: inn.total_runs,
      wickets: inn.wickets,
      legal_balls: inn.legal_balls,
      overs: formatOvers(inn.legal_balls),
      run_rate: computeRunRate(inn.total_runs, inn.legal_balls),
    };
  });

  const maxOver = overCountRes.rows[0]?.max_over;
  const nextPredictableOver = maxOver === null || maxOver === undefined ? 0 : maxOver + 1;

  return {
    match: {
      id: match.id,
      title: match.title,
      team_a: match.team_a,
      team_b: match.team_b,
      status: match.status,
      current_innings: currentInnings,
      batting_team: teams.battingTeam,
      bowling_team: teams.bowlingTeam,
      last_seq: match.last_seq,
    },
    scorecard: {
      innings: currentInnings,
      batting_team: teams.battingTeam,
      bowling_team: teams.bowlingTeam,
      runs: sc.total_runs,
      wickets: sc.wickets,
      legal_balls: sc.legal_balls,
      overs,
      run_rate: runRate,
      extras: sc.extras,
      wides: sc.wides,
      noballs: sc.noballs,
      fours: sc.fours,
      sixes: sc.sixes,
    },
    next_predictable_over: {
      innings: currentInnings,
      over: nextPredictableOver,
    },
    innings_summaries: inningsSummaries,
    batters,
    bowlers,
    recent_balls: recentBallsRes.rows.reverse(),
  };
}
