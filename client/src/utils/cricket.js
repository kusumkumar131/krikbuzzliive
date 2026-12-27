export function formatOvers(legalBalls) {
  const safe = Math.max(0, Number(legalBalls) || 0);
  const completed = Math.floor(safe / 6);
  const balls = safe % 6;
  return `${completed}.${balls}`;
}

export function formatRunRate(runs, legalBalls) {
  if (!legalBalls || legalBalls <= 0) return '0.00';
  return ((runs / legalBalls) * 6).toFixed(2);
}

export function getBallOutcome(ball) {
  if (ball.is_wicket) {
    return {
      label: 'W',
      longLabel: ball.wicket_type ? `Wicket (${ball.wicket_type})` : 'Wicket',
      pillClass:
        'bg-rose-500/20 text-rose-300 border-rose-500/50 ring-1 ring-rose-500/30',
      accentClass: 'border-l-rose-500',
      category: 'wicket',
    };
  }
  if (ball.extra_type === 'wide') {
    return {
      label: 'WD',
      longLabel: `Wide (+${ball.extras || 1})`,
      pillClass: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
      accentClass: 'border-l-amber-500',
      category: 'extra',
    };
  }
  if (ball.extra_type === 'noball') {
    const label = ball.runs_off_bat > 0 ? `NB+${ball.runs_off_bat}` : 'NB';
    return {
      label,
      longLabel: `No Ball (+${(ball.extras || 1) + (ball.runs_off_bat || 0)})`,
      pillClass: 'bg-amber-500/20 text-amber-200 border-amber-400/50',
      accentClass: 'border-l-amber-400',
      category: 'extra',
    };
  }
  if (ball.runs_off_bat === 6) {
    return {
      label: '6',
      longLabel: 'Six runs',
      pillClass:
        'bg-amber-400/20 text-amber-200 border-amber-300/60 ring-1 ring-amber-400/30',
      accentClass: 'border-l-amber-400',
      category: 'boundary',
    };
  }
  if (ball.runs_off_bat === 4) {
    return {
      label: '4',
      longLabel: 'Four runs',
      pillClass:
        'bg-sky-500/20 text-sky-300 border-sky-400/50 ring-1 ring-sky-500/30',
      accentClass: 'border-l-sky-400',
      category: 'boundary',
    };
  }
  if (ball.runs_off_bat === 0) {
    return {
      label: '0',
      longLabel: 'Dot ball',
      pillClass: 'bg-slate-800/80 text-slate-400 border-slate-700',
      accentClass: 'border-l-slate-700',
      category: 'dot',
    };
  }
  return {
    label: String(ball.runs_off_bat),
    longLabel: `${ball.runs_off_bat} run${ball.runs_off_bat === 1 ? '' : 's'}`,
    pillClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
    accentClass: 'border-l-emerald-500/70',
    category: 'run',
  };
}

export function formatBallLabel(ball) {
  if (ball.ball_in_over !== null && ball.ball_in_over !== undefined) {
    return `${ball.over_num}.${ball.ball_in_over}`;
  }
  const tag = ball.extra_type === 'wide' ? 'WD' : 'NB';
  return `${ball.over_num}.${tag}`;
}

export function computeLiveSummary(match, balls) {
  if (!match) {
    return {
      currentInnings: 1,
      battingTeam: 'Team A',
      bowlingTeam: 'Team B',
      runs: 0,
      wickets: 0,
      legalBalls: 0,
      overs: '0.0',
      runRate: '0.00',
      extras: 0,
      fours: 0,
      sixes: 0,
      currentOverNum: 0,
      currentOverBalls: [],
      nextPredictInnings: 1,
      nextPredictOver: 0,
      startedOvers: new Set(),
      latestBatter: null,
      latestBowler: null,
      prevInningsScore: null,
      strikerStats: null,
      bowlerStats: null,
    };
  }

  let maxInnings = match.current_innings || 1;
  for (const b of balls) {
    if (b.innings > maxInnings) maxInnings = b.innings;
  }

  const currentInningsBalls = balls.filter((b) => b.innings === maxInnings);
  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let extras = 0;
  let fours = 0;
  let sixes = 0;
  const startedOvers = new Set();

  for (const b of currentInningsBalls) {
    runs += (b.runs_off_bat || 0) + (b.extras || 0);
    extras += b.extras || 0;
    if (b.is_wicket) wickets += 1;
    if (b.extra_type === null) legalBalls += 1;
    if (b.runs_off_bat === 4) fours += 1;
    if (b.runs_off_bat === 6) sixes += 1;
    startedOvers.add(`${b.innings}:${b.over_num}`);
  }

  const isOdd = maxInnings % 2 === 1;
  const battingTeam = isOdd ? match.team_a : match.team_b;
  const bowlingTeam = isOdd ? match.team_b : match.team_a;

  const currentOverNum =
    currentInningsBalls.length === 0
      ? 0
      : currentInningsBalls[currentInningsBalls.length - 1].over_num;
  const currentOverBalls = currentInningsBalls.filter(
    (b) => b.over_num === currentOverNum
  );

  // Determine the next predictable (innings, over) that has NOT started yet
  const maxOverInCurrent =
    currentInningsBalls.length === 0
      ? -1
      : Math.max(...currentInningsBalls.map((b) => b.over_num));
  const inningsFinished = wickets >= 10 || legalBalls >= 120;
  const nextPredictInnings = inningsFinished ? maxInnings + 1 : maxInnings;
  const nextPredictOver = inningsFinished ? 0 : maxOverInCurrent + 1;

  const lastBall =
    currentInningsBalls.length > 0
      ? currentInningsBalls[currentInningsBalls.length - 1]
      : null;

  let strikerStats = null;
  let bowlerStats = null;

  if (lastBall) {
    const sb = currentInningsBalls.filter((b) => b.batter === lastBall.batter);
    strikerStats = {
      name: lastBall.batter,
      runs: sb.reduce((sum, x) => sum + (x.runs_off_bat || 0), 0),
      balls: sb.filter((x) => x.extra_type === null || x.extra_type === 'noball')
        .length,
    };
    const bb = currentInningsBalls.filter((b) => b.bowler === lastBall.bowler);
    const bwLegal = bb.filter((x) => x.extra_type === null).length;
    bowlerStats = {
      name: lastBall.bowler,
      wickets: bb.filter((x) => x.is_wicket).length,
      runs: bb.reduce((sum, x) => sum + (x.runs_off_bat || 0) + (x.extras || 0), 0),
      overs: formatOvers(bwLegal),
    };
  }

  let prevInningsScore = null;
  if (maxInnings > 1) {
    const prevBalls = balls.filter((b) => b.innings === maxInnings - 1);
    if (prevBalls.length > 0) {
      const prevRuns = prevBalls.reduce(
        (sum, x) => sum + (x.runs_off_bat || 0) + (x.extras || 0),
        0
      );
      const prevWkts = prevBalls.filter((x) => x.is_wicket).length;
      const prevLegal = prevBalls.filter((x) => x.extra_type === null).length;
      prevInningsScore = {
        innings: maxInnings - 1,
        team: (maxInnings - 1) % 2 === 1 ? match.team_a : match.team_b,
        runs: prevRuns,
        wickets: prevWkts,
        overs: formatOvers(prevLegal),
      };
    }
  }

  return {
    currentInnings: maxInnings,
    battingTeam,
    bowlingTeam,
    runs,
    wickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate: formatRunRate(runs, legalBalls),
    extras,
    fours,
    sixes,
    currentOverNum,
    currentOverBalls,
    nextPredictInnings,
    nextPredictOver,
    startedOvers,
    latestBatter: lastBall?.batter || null,
    latestBowler: lastBall?.bowler || null,
    prevInningsScore,
    strikerStats,
    bowlerStats,
    inningsFinished,
  };
}
