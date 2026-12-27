import { Info, TrendingUp, Clock, AlertCircle } from 'lucide-react';
import { formatTimestamp } from '../utils/cricket';
import { OverByOverChart, ScoringBreakdownBar } from './AnalyticsCharts';

/**
 * Right-rail / reusable AI Insights card.
 * Strictly avoids fabricating win probability or confidence percentages
 * when no ML win-probability endpoint exists in the backend API.
 */
export function AIInsightsPanel({ summary, lastUpdatedAt }) {
  const analytics = summary.currentAnalytics;
  const topBatter =
    analytics.batters.length > 0
      ? [...analytics.batters].sort((a, b) => b.runs - a.runs)[0]
      : null;
  const topBowler = analytics.bowlers.length > 0 ? analytics.bowlers[0] : null;

  return (
    <section
      className="rounded-xl border border-navy-700 bg-navy-900"
      aria-labelledby="ai-insights-heading"
    >
      <div className="flex items-center justify-between gap-2 border-b border-navy-800 px-4 py-3">
        <div className="flex items-center gap-2">
          <TrendingUp className="h-4 w-4 text-teal-400" aria-hidden="true" />
          <h2 id="ai-insights-heading" className="text-sm font-bold text-white">
            AI Match Insights
          </h2>
        </div>
        <span className="rounded border border-navy-700 bg-navy-800 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-300">
          Estimates Only
        </span>
      </div>

      <div className="space-y-4 p-4">
        {/* Win Probability — honest unavailable state */}
        <div className="rounded-lg border border-navy-700 bg-navy-950/60 p-3">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-200">
              Win Probability
            </span>
            <span className="rounded border border-navy-700 bg-navy-800 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-400">
              Unavailable
            </span>
          </div>

          <div className="mt-2 flex items-center justify-between text-[11px] font-medium text-slate-400">
            <span>{summary.battingTeam}: N/A</span>
            <span>{summary.bowlingTeam}: N/A</span>
          </div>
          <div
            className="mt-1.5 h-2 w-full rounded-full bg-navy-800 overflow-hidden"
            role="img"
            aria-label="Win probability data unavailable from current API"
          >
            <div className="h-full w-full prob-unavailable-track" />
          </div>

          <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-relaxed text-slate-400">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
            <span>
              No win-probability or confidence model endpoint is provided by the
              current backend. Use the verified live match evidence below and the
              Over Forecast game for analysis.
            </span>
          </p>
        </div>

        {/* Concise factual evidence from live SQL / ball stream */}
        <div>
          <h3 className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Verified Match Evidence (Live Data)
          </h3>
          <dl className="grid grid-cols-2 gap-2">
            <div className="rounded-lg border border-navy-800 bg-navy-950/40 px-3 py-2">
              <dt className="text-[10px] text-slate-400">Current RR</dt>
              <dd className="mt-0.5 font-mono text-sm font-bold text-teal-400 tabular-nums">
                {summary.runRate}
              </dd>
            </div>
            <div className="rounded-lg border border-navy-800 bg-navy-950/40 px-3 py-2">
              <dt className="text-[10px] text-slate-400">Last 2 Overs RR</dt>
              <dd className="mt-0.5 font-mono text-sm font-bold text-slate-100 tabular-nums">
                {analytics.recentTwoOverRunRate ?? '—'}
              </dd>
            </div>
            <div className="rounded-lg border border-navy-800 bg-navy-950/40 px-3 py-2">
              <dt className="text-[10px] text-slate-400">Boundary Share</dt>
              <dd className="mt-0.5 font-mono text-sm font-bold text-slate-100 tabular-nums">
                {analytics.runs > 0 ? `${analytics.boundaryRunSharePct}%` : '—'}
              </dd>
            </div>
            <div className="rounded-lg border border-navy-800 bg-navy-950/40 px-3 py-2">
              <dt className="text-[10px] text-slate-400">Dot Balls</dt>
              <dd className="mt-0.5 font-mono text-sm font-bold text-slate-100 tabular-nums">
                {analytics.legalBalls > 0 ? analytics.dots : '—'}
              </dd>
            </div>
          </dl>

          {(topBatter || topBowler) && (
            <ul className="mt-2.5 space-y-1.5 text-xs text-slate-300">
              {topBatter && (
                <li className="flex items-center justify-between gap-2 rounded-lg border border-navy-800/80 bg-navy-950/30 px-2.5 py-1.5">
                  <span className="text-slate-400 truncate">
                    Top batter: <strong className="text-slate-100">{topBatter.name}</strong>
                  </span>
                  <span className="shrink-0 font-mono text-teal-300 tabular-nums">
                    {topBatter.runs} ({topBatter.balls})
                  </span>
                </li>
              )}
              {topBowler && (
                <li className="flex items-center justify-between gap-2 rounded-lg border border-navy-800/80 bg-navy-950/30 px-2.5 py-1.5">
                  <span className="text-slate-400 truncate">
                    Top bowler: <strong className="text-slate-100">{topBowler.name}</strong>
                  </span>
                  <span className="shrink-0 font-mono text-slate-200 tabular-nums">
                    {topBowler.wickets}-{topBowler.runs} ({topBowler.overs})
                  </span>
                </li>
              )}
            </ul>
          )}
        </div>

        {/* Footer provenance */}
        <div className="flex items-center justify-between border-t border-navy-800 pt-2.5 text-[10px] text-slate-400">
          <span className="inline-flex items-center gap-1">
            <Info className="h-3 w-3 text-slate-500" aria-hidden="true" />
            Derived from SQL ball records
          </span>
          <span className="inline-flex items-center gap-1 font-mono tabular-nums">
            <Clock className="h-3 w-3 text-slate-500" aria-hidden="true" />
            {formatTimestamp(lastUpdatedAt)}
          </span>
        </div>
      </div>
    </section>
  );
}

/**
 * Full-page AI Insights view accessible from top navigation.
 */
export function AIInsightsPage({ summary, lastUpdatedAt, analystSlot }) {
  const analytics = summary.currentAnalytics;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-2 border-b border-navy-800 pb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-white">
            AI Match Intelligence
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Evidence-based analytics derived from live match deliveries — no fabricated probabilities.
          </p>
        </div>
        <span className="rounded border border-navy-700 bg-navy-900 px-2.5 py-1 font-mono text-[11px] text-slate-300 tabular-nums">
          {summary.battingTeam} {summary.runs}/{summary.wickets} ({summary.overs} ov)
        </span>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-7">
          <AIInsightsPanel summary={summary} lastUpdatedAt={lastUpdatedAt} />

          <section className="rounded-xl border border-navy-700 bg-navy-900 p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold text-white">
                Over-by-Over Run Momentum
              </h2>
              <span className="text-[11px] text-slate-400">
                Innings {analytics.innings}
              </span>
            </div>
            <OverByOverChart oversList={analytics.oversList} height={156} />
          </section>

          <section className="rounded-xl border border-navy-700 bg-navy-900 p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold text-white">
                Scoring Distribution
              </h2>
              <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                {analytics.extras} extras ({analytics.wides}wd, {analytics.noballs}nb)
              </span>
            </div>
            <ScoringBreakdownBar analytics={analytics} />
          </section>
        </div>

        <div className="lg:col-span-5">{analystSlot}</div>
      </div>
    </div>
  );
}
