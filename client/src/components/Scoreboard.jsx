import { Clock, AlertTriangle } from 'lucide-react';
import {
  formatTimestamp,
  getBallOutcome,
  getMatchStatusMeta,
} from '../utils/cricket';

export function Scoreboard({
  match,
  summary,
  status,
  lastUpdatedAt,
  isStale,
  loading,
}) {
  if (loading && !summary.currentAnalytics.lastBall) {
    return (
      <section
        className="rounded-xl border border-navy-700 bg-navy-900 p-5"
        aria-busy="true"
        aria-label="Loading live scorecard"
      >
        <div className="h-4 w-48 animate-pulse rounded bg-navy-800" />
        <div className="mt-4 h-10 w-56 animate-pulse rounded bg-navy-800" />
        <div className="mt-4 h-6 w-full animate-pulse rounded bg-navy-800" />
      </section>
    );
  }

  const meta = getMatchStatusMeta(match);
  const isSimulated = match?.id === 'demo';

  return (
    <section
      className="rounded-xl border border-navy-700 bg-navy-900"
      aria-label="Live match scorecard"
      aria-live="polite"
      aria-atomic="false"
    >
      {/* Metadata strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-navy-800 px-4 py-2.5 sm:px-5">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span
            className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider leading-none ${meta.badgeClass}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} aria-hidden="true" />
            {meta.label}
          </span>
          {isSimulated && (
            <span className="rounded border border-navy-700 bg-navy-800 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-300">
              Simulated Data
            </span>
          )}
          <span className="truncate text-xs font-medium text-slate-400">
            {match?.title || 'Loading match…'}
          </span>
        </div>

        <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums text-slate-400">
          {isStale && (
            <span
              className="inline-flex items-center gap-1 rounded border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 font-sans text-[10px] font-semibold text-amber-300"
              role="status"
            >
              <AlertTriangle className="h-3 w-3" aria-hidden="true" />
              {status === 'offline' ? 'Disconnected' : 'Delayed update'}
            </span>
          )}
          <span className="inline-flex items-center gap-1" title="Last delivery timestamp">
            <Clock className="h-3 w-3 text-slate-500" aria-hidden="true" />
            Updated {formatTimestamp(lastUpdatedAt)}
          </span>
        </div>
      </div>

      {/* Main scoreline */}
      <div className="p-4 sm:p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <span className="font-semibold text-slate-200">{summary.battingTeam}</span>
              <span>batting</span>
              <span className="text-navy-600">·</span>
              <span className="font-mono text-teal-400">
                Innings {summary.currentInnings}
              </span>
            </div>

            <div className="mt-1.5 flex items-baseline gap-3 flex-wrap">
              <span className="font-mono text-3xl font-bold tracking-tight text-white tabular-nums sm:text-4xl">
                {summary.runs}/{summary.wickets}
              </span>
              <span className="font-mono text-base font-medium text-slate-300 tabular-nums">
                ({summary.overs} ov)
              </span>
            </div>

            {/* Chase / Previous innings context (only when backed by real prior innings data) */}
            {summary.target !== null && summary.runsNeeded !== null ? (
              <p className="mt-1.5 text-xs text-teal-300 font-medium">
                {summary.runsNeeded > 0
                  ? `Target ${summary.target} · Need ${summary.runsNeeded} runs off ${summary.ballsRemaining} balls`
                  : `Target ${summary.target} surpassed`}
              </p>
            ) : summary.prevInningsScore ? (
              <p className="mt-1.5 text-xs font-mono text-slate-400 tabular-nums">
                Prev Inn {summary.prevInningsScore.innings}:{' '}
                {summary.prevInningsScore.team} {summary.prevInningsScore.runs}/
                {summary.prevInningsScore.wickets} ({summary.prevInningsScore.overs} ov)
              </p>
            ) : (
              <p className="mt-1.5 text-xs text-slate-400">
                {summary.inningsFinished
                  ? `Innings ${summary.currentInnings} complete · Next innings starting`
                  : `${summary.bowlingTeam} bowling`}
              </p>
            )}
          </div>

          {/* Crisp metric tiles */}
          <dl className="grid grid-cols-3 gap-2 sm:flex sm:gap-2.5 shrink-0">
            <div className="rounded-lg border border-navy-700 bg-navy-850 px-3 py-2 text-left sm:min-w-[82px]">
              <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                CRR
              </dt>
              <dd className="mt-0.5 font-mono text-base font-bold text-teal-400 tabular-nums">
                {summary.runRate}
              </dd>
            </div>
            <div className="rounded-lg border border-navy-700 bg-navy-850 px-3 py-2 text-left sm:min-w-[82px]">
              <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                RRR
              </dt>
              <dd
                className="mt-0.5 font-mono text-base font-bold text-slate-100 tabular-nums"
                title={
                  summary.requiredRunRate
                    ? 'Derived from previous innings target'
                    : 'Not applicable until chasing a completed innings target'
                }
              >
                {summary.requiredRunRate ?? '—'}
              </dd>
            </div>
            <div className="rounded-lg border border-navy-700 bg-navy-850 px-3 py-2 text-left sm:min-w-[92px]">
              <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                4s / 6s
              </dt>
              <dd className="mt-0.5 font-mono text-base font-bold text-slate-100 tabular-nums">
                <span className="text-sky-300">{summary.fours}</span>
                <span className="mx-1 text-navy-600">/</span>
                <span className="text-teal-300">{summary.sixes}</span>
              </dd>
            </div>
          </dl>
        </div>

        {/* Crease & This-Over bar */}
        <div className="mt-4 flex flex-col gap-3 border-t border-navy-800 pt-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs">
            {summary.strikerStats ? (
              <div className="flex items-baseline gap-1.5">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Striker
                </span>
                <span className="font-semibold text-white">
                  {summary.strikerStats.name}
                </span>
                <span className="font-mono text-teal-300 tabular-nums">
                  {summary.strikerStats.runs} ({summary.strikerStats.balls})
                </span>
              </div>
            ) : (
              <span className="text-slate-400">Waiting for first delivery…</span>
            )}

            {summary.bowlerStats && (
              <div className="flex items-baseline gap-1.5">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Bowler
                </span>
                <span className="font-semibold text-slate-200">
                  {summary.bowlerStats.name}
                </span>
                <span className="font-mono text-slate-300 tabular-nums">
                  {summary.bowlerStats.wickets}-{summary.bowlerStats.runs} (
                  {summary.bowlerStats.overs})
                </span>
              </div>
            )}
          </div>

          {summary.currentOverBalls.length > 0 && (
            <div
              className="flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0"
              aria-label={`Over ${summary.currentOverNum + 1} ball outcomes`}
            >
              <span className="mr-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Ov {summary.currentOverNum + 1}
              </span>
              {summary.currentOverBalls.map((b) => {
                const outcome = getBallOutcome(b);
                return (
                  <span
                    key={b.seq}
                    title={outcome.longLabel}
                    className={`inline-flex h-6 min-w-[24px] items-center justify-center rounded border px-1 font-mono text-[11px] font-bold leading-none ${outcome.pillClass}`}
                  >
                    {outcome.label}
                  </span>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
