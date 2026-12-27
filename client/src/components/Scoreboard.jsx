import { Radio, RefreshCw, WifiOff, User, LogOut, Zap, Shield } from 'lucide-react';
import { getBallOutcome } from '../utils/cricket';

const STATUS_META = {
  live: {
    label: 'Live',
    icon: Radio,
    className:
      'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
    dotClass: 'bg-emerald-400 animate-pulse',
  },
  reconnecting: {
    label: 'Reconnecting',
    icon: RefreshCw,
    className: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
    dotClass: 'bg-amber-400 animate-ping',
  },
  offline: {
    label: 'Offline',
    icon: WifiOff,
    className: 'bg-rose-500/15 text-rose-300 border-rose-500/40',
    dotClass: 'bg-rose-400',
  },
};

export function Scoreboard({
  match,
  summary,
  status,
  user,
  onOpenAuth,
  onLogout,
  onSimulateBall,
  simulating,
}) {
  const statusInfo = STATUS_META[status] || STATUS_META.offline;
  const StatusIcon = statusInfo.icon;

  return (
    <header className="sticky top-0 z-30 border-b border-pitch-700/80 bg-pitch-900/95 backdrop-blur-md">
      <div className="mx-auto max-w-3xl px-4 pt-3 pb-2.5">
        {/* Top brand & auth row */}
        <div className="flex items-center justify-between gap-2 pb-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <div
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-turf-400 to-emerald-600 text-pitch-950 font-extrabold text-sm shadow-sm shadow-emerald-500/20"
              aria-hidden="true"
            >
              K
            </div>
            <span className="font-bold tracking-tight text-white text-sm sm:text-base whitespace-nowrap">
              Krikbuzz <span className="text-turf-400">Live</span>
            </span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold leading-none ${statusInfo.className}`}
              role="status"
              aria-live="polite"
            >
              <span className={`h-1.5 w-1.5 rounded-full ${statusInfo.dotClass}`} aria-hidden="true" />
              <StatusIcon
                className={`h-3 w-3 ${status === 'reconnecting' ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {statusInfo.label}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {user?.role === 'admin' && (
              <button
                type="button"
                onClick={onSimulateBall}
                disabled={simulating}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-500/15 px-2.5 py-1.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/25 disabled:opacity-50"
                title="Trigger next ball immediately (Admin)"
              >
                <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">
                  {simulating ? 'Bowling...' : 'Next Ball'}
                </span>
              </button>
            )}

            {user ? (
              <div className="flex items-center gap-1.5">
                <div className="flex items-center gap-1.5 rounded-lg border border-pitch-700 bg-pitch-800/90 px-2.5 py-1 text-xs">
                  {user.role === 'admin' ? (
                    <Shield className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                  ) : (
                    <User className="h-3.5 w-3.5 text-turf-400" aria-hidden="true" />
                  )}
                  <span className="max-w-[90px] truncate font-medium text-slate-200 sm:max-w-[140px]">
                    {user.name}
                  </span>
                  <span className="hidden rounded bg-pitch-700 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-slate-300 sm:inline">
                    {user.role}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onLogout}
                  aria-label="Log out"
                  title="Log out"
                  className="rounded-lg border border-pitch-700 bg-pitch-800 p-1.5 text-slate-400 transition hover:border-rose-500/40 hover:text-rose-300"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                className="inline-flex items-center gap-1.5 rounded-lg bg-turf-500 px-3 py-1.5 text-xs font-semibold text-pitch-950 transition hover:bg-turf-400"
              >
                <User className="h-3.5 w-3.5" aria-hidden="true" />
                Sign in
              </button>
            )}
          </div>
        </div>

        {/* Live Match Scoreline (aria-live="polite") */}
        <div
          aria-live="polite"
          aria-atomic="false"
          className="rounded-xl border border-pitch-700/80 bg-gradient-to-br from-pitch-800/95 via-pitch-800/80 to-pitch-900 p-3 shadow-inner"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-[11px] font-medium text-slate-400">
                <span className="truncate">
                  {match?.team_a || 'India'} vs {match?.team_b || 'Australia'}
                </span>
                <span className="text-pitch-600">•</span>
                <span className="shrink-0 uppercase tracking-wider text-turf-400">
                  Inn {summary.currentInnings}
                </span>
              </div>

              <div className="mt-1 flex items-baseline gap-2.5 flex-wrap">
                <h1 className="text-sm font-bold text-slate-200 uppercase tracking-wide">
                  {summary.battingTeam}
                </h1>
                <span className="font-mono text-2xl sm:text-3xl font-extrabold tracking-tight text-white tabular-nums">
                  {summary.runs}/{summary.wickets}
                </span>
                <span className="font-mono text-sm font-semibold text-slate-300 tabular-nums">
                  ({summary.overs} ov)
                </span>
              </div>

              {summary.prevInningsScore && (
                <p className="mt-0.5 text-[11px] text-slate-400 font-mono tabular-nums">
                  Prev Inn {summary.prevInningsScore.innings}: {summary.prevInningsScore.team}{' '}
                  {summary.prevInningsScore.runs}/{summary.prevInningsScore.wickets} (
                  {summary.prevInningsScore.overs})
                </p>
              )}
            </div>

            <div className="flex flex-col items-end gap-1 shrink-0">
              <div className="rounded-lg border border-pitch-700 bg-pitch-900/90 px-2.5 py-1 text-right">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Run Rate
                </div>
                <div className="font-mono text-base font-bold text-turf-400 tabular-nums leading-tight">
                  {summary.runRate}
                </div>
              </div>
              <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                4s: <span className="text-sky-300">{summary.fours}</span> · 6s:{' '}
                <span className="text-amber-300">{summary.sixes}</span>
              </div>
            </div>
          </div>

          {/* Striker / Bowler / This over strip */}
          <div className="mt-2.5 flex flex-col gap-2 border-t border-pitch-700/70 pt-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3 text-[11px] text-slate-300 min-w-0 truncate">
              {summary.strikerStats ? (
                <span className="truncate">
                  <span className="text-slate-400">Bat:</span>{' '}
                  <strong className="font-semibold text-white">
                    {summary.strikerStats.name}
                  </strong>{' '}
                  <span className="font-mono text-emerald-300 tabular-nums">
                    {summary.strikerStats.runs}({summary.strikerStats.balls})
                  </span>
                </span>
              ) : (
                <span className="text-slate-400">Waiting for first delivery...</span>
              )}
              {summary.bowlerStats && (
                <span className="truncate border-l border-pitch-700 pl-3">
                  <span className="text-slate-400">Bowl:</span>{' '}
                  <strong className="font-semibold text-slate-200">
                    {summary.bowlerStats.name}
                  </strong>{' '}
                  <span className="font-mono text-slate-300 tabular-nums">
                    {summary.bowlerStats.wickets}-{summary.bowlerStats.runs} (
                    {summary.bowlerStats.overs})
                  </span>
                </span>
              )}
            </div>

            {summary.currentOverBalls.length > 0 && (
              <div
                className="flex items-center gap-1 overflow-x-auto shrink-0"
                aria-label={`Current over ${summary.currentOverNum + 1} deliveries`}
              >
                <span className="mr-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  Ov {summary.currentOverNum + 1}
                </span>
                {summary.currentOverBalls.map((b) => {
                  const outcome = getBallOutcome(b);
                  return (
                    <span
                      key={b.seq}
                      title={outcome.longLabel}
                      className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded-full border px-1 font-mono text-[10px] font-bold leading-none ${outcome.pillClass}`}
                    >
                      {outcome.label}
                    </span>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
