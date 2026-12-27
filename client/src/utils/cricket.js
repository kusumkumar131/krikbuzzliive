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

export function formatTimestamp(value) {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function getBallOutcome(ball) {
  if (ball.is_wicket) {
    return {
      label: 'W',
      longLabel: ball.wicket_type ? `Wicket (${ball.wicket_type})` : 'Wicket',
      pillClass: 'bg-red-500/15 text-red-400 border-red-500/40',
      accentClass: 'border-l-red-500',
      barColor: '#EF4444',
      category: 'wicket',
    };
  }
  if (ball.extra_type === 'wide') {
    return {
      label: 'WD',
      longLabel: `Wide (+${ball.extras || 1})`,
      pillClass: 'bg-amber-500/10 text-amber-300 border-amber-500/35',
      accentClass: 'border-l-amber-400',
      barColor: '#F59E0B',
      category: 'extra',
    };
  }
  if (ball.extra_type === 'noball') {
    const label = ball.runs_off_bat > 0 ? `NB+${ball.runs_off_bat}` : 'NB';
    return {
      label,
      longLabel: `No Ball (+${(ball.extras || 1) + (ball.runs_off_bat || 0)})`,
      pillClass: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
      accentClass: 'border-l-amber-400',
      barColor: '#F59E0B',
      category: 'extra',
    };
  }
  if (ball.runs_off_bat === 6) {
    return {
      label: '6',
      longLabel: 'Six runs',
      pillClass: 'bg-teal-400/15 text-teal-300 border-teal-400/45',
      accentClass: 'border-l-teal-400',
      barColor: '#2DD4BF',
      category: 'boundary',
    };
  }
  if (ball.runs_off_bat === 4) {
    return {
      label: '4',
      longLabel: 'Four runs',
      pillClass: 'bg-sky-400/15 text-sky-300 border-sky-400/40',
      accentClass: 'border-l-sky-400',
      barColor: '#38BDF8',
      category: 'boundary',
    };
  }
  if (ball.runs_off_bat === 0) {
    return {
      label: '0',
      longLabel: 'Dot ball',
      pillClass: 'bg-navy-800 text-slate-400 border-navy-700',
      accentClass: 'border-l-navy-700',
      barColor: '#475569',
      category: 'dot',
    };
  }
  return {
    label: String(ball.runs_off_bat),
    longLabel: `${ball.runs_off_bat} run${ball.runs_off_bat === 1 ? '' : 's'}`,
    pillClass: 'bg-navy-800 text-slate-100 border-navy-600',
    accentClass: 'border-l-slate-500',
    barColor: '#94A3B8',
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

export function getMatchStatusMeta(match) {
  const raw = String(match?.status || '').toLowerCase();
  if (raw === 'live') {
    return {
      key: 'live',
      label: 'Live',
      badgeClass: 'bg-red-500/15 text-red-400 border-red-500/35',
      dotClass: 'bg-red-500',
    };
  }
  if (raw === 'upcoming' || raw === 'scheduled') {
    return {
      key: 'upcoming',
      label: 'Upcoming',
      badgeClass: 'bg-sky-400/10 text-sky-300 border-sky-400/30',
      dotClass: 'bg-sky-400',
    };
  }
  if (raw === 'completed' || raw === 'finished' || raw === 'result') {
    return {
      key: 'completed',
      label: 'Completed',
      badgeClass: 'bg-navy-800 text-slate-300 border-navy-600',
      dotClass: 'bg-slate-400',
    };
  }
  return {
    key: raw || 'unknown',
    label: match?.status || 'Unknown',
    badgeClass: 'bg-navy-800 text-slate-300 border-navy-600',
    dotClass: 'bg-slate-400',
  };
}

/**
 * Computes full innings-level scorecard, batting/bowling tables, over-by-over
 * timeline, fall of wickets, key events, and scoring breakdown strictly from
 * real ball-by-ball records. Never fabricates missing stats.
 */
export function computeInningsAnalytics(match, balls, selectedInnings) {
  const empty = {
    innings: selectedInnings || 1,
    battingTeam: match?.team_a || 'Team A',
    bowlingTeam: match?.team_b || 'Team B',
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    overs: '0.0',
    runRate: '0.00',
    runRateNum: 0,
    extras: 0,
    wides: 0,
    noballs: 0,
    fours: 0,
    sixes: 0,
    dots: 0,
    singles: 0,
    doubles: 0,
    triples: 0,
    batters: [],
    bowlers: [],
    oversList: [],
    fallOfWickets: [],
    keyEvents: [],
    recentTwoOverRunRate: null,
    boundaryRunSharePct: 0,
    lastBall: null,
    inningsBalls: [],
  };

  if (!match) return empty;

  const inn = selectedInnings || match.current_innings || 1;
  const isOdd = inn % 2 === 1;
  const battingTeam = isOdd ? match.team_a : match.team_b;
  const bowlingTeam = isOdd ? match.team_b : match.team_a;
  const inningsBalls = balls.filter((b) => b.innings === inn);

  if (inningsBalls.length === 0) {
    return { ...empty, innings: inn, battingTeam, bowlingTeam };
  }

  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let extras = 0;
  let wides = 0;
  let noballs = 0;
  let fours = 0;
  let sixes = 0;
  let dots = 0;
  let singles = 0;
  let doubles = 0;
  let triples = 0;

  const batterMap = new Map();
  const bowlerMap = new Map();
  const overMap = new Map();
  const fallOfWickets = [];
  const keyEvents = [];

  for (const b of inningsBalls) {
    const ballRuns = (b.runs_off_bat || 0) + (b.extras || 0);
    runs += ballRuns;
    extras += b.extras || 0;
    if (b.extra_type === 'wide') wides += 1;
    if (b.extra_type === 'noball') noballs += 1;
    if (b.extra_type === null) legalBalls += 1;
    if (b.is_wicket) wickets += 1;

    if (b.extra_type === null) {
      if (b.runs_off_bat === 0 && !b.is_wicket) dots += 1;
      else if (b.runs_off_bat === 1) singles += 1;
      else if (b.runs_off_bat === 2) doubles += 1;
      else if (b.runs_off_bat === 3) triples += 1;
    }
    if (b.runs_off_bat === 4) fours += 1;
    if (b.runs_off_bat === 6) sixes += 1;

    // Batting aggregation
    if (!batterMap.has(b.batter)) {
      batterMap.set(b.batter, {
        name: b.batter,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        isOut: false,
        wicketType: null,
        dismissedBy: null,
        order: batterMap.size,
      });
    }
    const bat = batterMap.get(b.batter);
    bat.runs += b.runs_off_bat || 0;
    if (b.extra_type === null || b.extra_type === 'noball') {
      bat.balls += 1;
    }
    if (b.runs_off_bat === 4) bat.fours += 1;
    if (b.runs_off_bat === 6) bat.sixes += 1;
    if (b.is_wicket) {
      bat.isOut = true;
      bat.wicketType = b.wicket_type || 'out';
      bat.dismissedBy = b.bowler;
    }

    // Bowling aggregation
    if (!bowlerMap.has(b.bowler)) {
      bowlerMap.set(b.bowler, {
        name: b.bowler,
        legalBalls: 0,
        runs: 0,
        wickets: 0,
        wides: 0,
        noballs: 0,
        dots: 0,
      });
    }
    const bw = bowlerMap.get(b.bowler);
    bw.runs += ballRuns;
    if (b.extra_type === null) {
      bw.legalBalls += 1;
      if (b.runs_off_bat === 0 && !b.is_wicket) bw.dots += 1;
    }
    if (b.extra_type === 'wide') bw.wides += 1;
    if (b.extra_type === 'noball') bw.noballs += 1;
    if (b.is_wicket && (b.wicket_type || '').toLowerCase() !== 'run out') {
      bw.wickets += 1;
    }

    // Over aggregation
    if (!overMap.has(b.over_num)) {
      overMap.set(b.over_num, {
        overNum: b.over_num,
        bowler: b.bowler,
        balls: [],
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        boundaries: 0,
      });
    }
    const ov = overMap.get(b.over_num);
    ov.balls.push(b);
    ov.runs += ballRuns;
    if (b.is_wicket) ov.wickets += 1;
    if (b.extra_type === null) ov.legalBalls += 1;
    if (b.runs_off_bat === 4 || b.runs_off_bat === 6) ov.boundaries += 1;

    // Fall of wickets
    if (b.is_wicket) {
      fallOfWickets.push({
        wicketNum: wickets,
        score: runs,
        overLabel: formatBallLabel(b),
        batter: b.batter,
        bowler: b.bowler,
        wicketType: b.wicket_type || 'out',
        seq: b.seq,
      });
    }

    // Meaningful key events (wickets & boundaries)
    if (b.is_wicket || b.runs_off_bat === 4 || b.runs_off_bat === 6) {
      keyEvents.push(b);
    }
  }

  const batters = Array.from(batterMap.values())
    .sort((a, b) => a.order - b.order)
    .map((b) => ({
      ...b,
      strikeRate: b.balls > 0 ? ((b.runs / b.balls) * 100).toFixed(1) : '0.0',
    }));

  const bowlers = Array.from(bowlerMap.values())
    .sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)
    .map((bw) => ({
      ...bw,
      overs: formatOvers(bw.legalBalls),
      economy: formatRunRate(bw.runs, bw.legalBalls),
    }));

  const oversList = Array.from(overMap.values()).sort(
    (a, b) => a.overNum - b.overNum
  );

  // Recent 2-over run rate from real balls
  const recentOvers = oversList.slice(-2);
  const recentRuns = recentOvers.reduce((s, o) => s + o.runs, 0);
  const recentLegal = recentOvers.reduce((s, o) => s + o.legalBalls, 0);
  const recentTwoOverRunRate =
    recentLegal > 0 ? formatRunRate(recentRuns, recentLegal) : null;

  const boundaryRuns = fours * 4 + sixes * 6;
  const boundaryRunSharePct =
    runs > 0 ? Math.round((boundaryRuns / runs) * 100) : 0;

  const runRateNum = legalBalls > 0 ? (runs / legalBalls) * 6 : 0;

  return {
    innings: inn,
    battingTeam,
    bowlingTeam,
    runs,
    wickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate: formatRunRate(runs, legalBalls),
    runRateNum,
    extras,
    wides,
    noballs,
    fours,
    sixes,
    dots,
    singles,
    doubles,
    triples,
    batters,
    bowlers,
    oversList,
    fallOfWickets,
    keyEvents: keyEvents.slice(-8).reverse(),
    recentTwoOverRunRate,
    boundaryRunSharePct,
    lastBall: inningsBalls[inningsBalls.length - 1],
    inningsBalls,
  };
}

export function computeLiveSummary(match, balls) {
  if (!match) {
    return {
      currentInnings: 1,
      availableInnings: [1],
      battingTeam: 'Team A',
      bowlingTeam: 'Team B',
      runs: 0,
      wickets: 0,
      legalBalls: 0,
      overs: '0.0',
      runRate: '0.00',
      requiredRunRate: null,
      target: null,
      runsNeeded: null,
      ballsRemaining: null,
      extras: 0,
      fours: 0,
      sixes: 0,
      currentOverNum: 0,
      currentOverBalls: [],
      nextPredictInnings: 1,
      nextPredictOver: 0,
      startedOvers: new Set(),
      prevInningsScore: null,
      strikerStats: null,
      bowlerStats: null,
      inningsFinished: false,
      currentAnalytics: computeInningsAnalytics(null, [], 1),
    };
  }

  const inningsSet = new Set([match.current_innings || 1]);
  let maxInnings = match.current_innings || 1;
  const startedOvers = new Set();

  for (const b of balls) {
    inningsSet.add(b.innings);
    if (b.innings > maxInnings) maxInnings = b.innings;
    startedOvers.add(`${b.innings}:${b.over_num}`);
  }

  const availableInnings = Array.from(inningsSet).sort((a, b) => a - b);
  const currentAnalytics = computeInningsAnalytics(match, balls, maxInnings);
  const lastBall = currentAnalytics.lastBall;
  const currentOverNum = lastBall ? lastBall.over_num : 0;
  const currentOverBalls = currentAnalytics.inningsBalls.filter(
    (b) => b.over_num === currentOverNum
  );

  const maxOverInCurrent =
    currentAnalytics.inningsBalls.length === 0
      ? -1
      : Math.max(...currentAnalytics.inningsBalls.map((b) => b.over_num));
  const inningsFinished =
    currentAnalytics.wickets >= 10 || currentAnalytics.legalBalls >= 120;
  const nextPredictInnings = inningsFinished ? maxInnings + 1 : maxInnings;
  const nextPredictOver = inningsFinished ? 0 : maxOverInCurrent + 1;

  // Previous innings context & honest RRR (derived strictly when prior innings exists)
  let prevInningsScore = null;
  let target = null;
  let requiredRunRate = null;
  let runsNeeded = null;
  let ballsRemaining = null;

  if (maxInnings > 1) {
    const prev = computeInningsAnalytics(match, balls, maxInnings - 1);
    if (prev.inningsBalls.length > 0) {
      prevInningsScore = {
        innings: maxInnings - 1,
        team: prev.battingTeam,
        runs: prev.runs,
        wickets: prev.wickets,
        overs: prev.overs,
      };
      // For even-numbered chasing innings in the simulated T20 loop, compute honest chase RRR
      if (maxInnings % 2 === 0 && !inningsFinished) {
        target = prev.runs + 1;
        runsNeeded = Math.max(0, target - currentAnalytics.runs);
        ballsRemaining = Math.max(0, 120 - currentAnalytics.legalBalls);
        if (ballsRemaining > 0 && runsNeeded > 0) {
          requiredRunRate = ((runsNeeded / ballsRemaining) * 6).toFixed(2);
        }
      }
    }
  }

  const strikerStats = lastBall
    ? currentAnalytics.batters.find((b) => b.name === lastBall.batter) || null
    : null;
  const bowlerStats = lastBall
    ? currentAnalytics.bowlers.find((bw) => bw.name === lastBall.bowler) || null
    : null;

  return {
    currentInnings: maxInnings,
    availableInnings,
    battingTeam: currentAnalytics.battingTeam,
    bowlingTeam: currentAnalytics.bowlingTeam,
    runs: currentAnalytics.runs,
    wickets: currentAnalytics.wickets,
    legalBalls: currentAnalytics.legalBalls,
    overs: currentAnalytics.overs,
    runRate: currentAnalytics.runRate,
    requiredRunRate,
    target,
    runsNeeded,
    ballsRemaining,
    extras: currentAnalytics.extras,
    fours: currentAnalytics.fours,
    sixes: currentAnalytics.sixes,
    currentOverNum,
    currentOverBalls,
    nextPredictInnings,
    nextPredictOver,
    startedOvers,
    prevInningsScore,
    strikerStats,
    bowlerStats,
    inningsFinished,
    currentAnalytics,
  };
}
