import { CalendarClock, CheckCircle2, Radio, ArrowRight } from 'lucide-react';
import { getMatchStatusMeta } from '../utils/cricket';

/**
 * Compact horizontal match selector strip used atop the Dashboard.
 */
export function MatchSelectorStrip({
  matches,
  selectedMatchId,
  onSelectMatch,
  loading,
  error,
  onRetry,
}) {
  if (loading && matches.length === 0) {
    return (
      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1" aria-busy="true">
        <div className="h-12 w-60 shrink-0 animate-pulse rounded-lg border border-navy-700 bg-navy-900" />
      </div>
    );
  }

  if (error && matches.length === 0) {
    return (
      <div
        role="alert"
        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300"
      >
        <span>Unable to load match list: {error}</span>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="rounded border border-red-400/40 bg-red-500/15 px-2.5 py-1 text-[11px] font-semibold text-red-200 transition hover:bg-red-500/25"
          >
            Retry
          </button>
        )}
      </div>
    );
  }

  if (matches.length === 0) {
    return (
      <div className="rounded-lg border border-navy-700 bg-navy-900 px-3 py-2 text-xs text-slate-400">
        No matches returned by <code className="font-mono text-slate-300">GET /api/matches</code>.
      </div>
    );
  }

  return (
    <div
      className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1"
      role="listbox"
      aria-label="Select a match"
    >
      {matches.map((m) => {
        const meta = getMatchStatusMeta(m);
        const active = m.id === selectedMatchId;
        return (
          <button
            key={m.id}
            type="button"
            role="option"
            aria-selected={active}
            onClick={() => onSelectMatch(m.id)}
            className={`group flex shrink-0 items-center gap-3 rounded-lg border px-3 py-2 text-left transition ${
              active
                ? 'border-teal-400/60 bg-navy-850 text-white'
                : 'border-navy-700 bg-navy-900 text-slate-300 hover:border-navy-600 hover:text-white'
            }`}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide leading-none ${meta.badgeClass}`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} aria-hidden="true" />
                  {meta.label}
                </span>
                <span className="font-mono text-[10px] text-slate-400">
                  Inn {m.current_innings}
                </span>
              </div>
              <p className="mt-1 text-xs font-semibold tracking-tight whitespace-nowrap">
                {m.team_a} <span className="text-slate-500">vs</span> {m.team_b}
              </p>
            </div>
            {m.id === 'demo' && (
              <span className="rounded bg-navy-800 border border-navy-700 px-1.5 py-0.5 text-[10px] font-medium text-slate-400">
                Simulated
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Full Matches Directory view grouped honestly into Live / Upcoming / Completed.
 * Displays real API matches only — empty states explain when none are seeded.
 */
export function MatchesDirectory({
  matches,
  selectedMatchId,
  onOpenMatch,
  loading,
  error,
}) {
  const groups = [
    {
      key: 'live',
      title: 'Live Matches',
      icon: Radio,
      emptyText: 'No matches are currently live.',
      items: matches.filter((m) => getMatchStatusMeta(m).key === 'live'),
    },
    {
      key: 'upcoming',
      title: 'Upcoming',
      icon: CalendarClock,
      emptyText:
        'No upcoming fixtures are currently provided by the matches API.',
      items: matches.filter((m) => getMatchStatusMeta(m).key === 'upcoming'),
    },
    {
      key: 'completed',
      title: 'Results',
      icon: CheckCircle2,
      emptyText:
        'No completed match results are currently provided by the matches API.',
      items: matches.filter((m) => getMatchStatusMeta(m).key === 'completed'),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-2 border-b border-navy-800 pb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-white">
            Match Directory
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Live fixtures returned directly from <code className="font-mono text-slate-300">GET /api/matches</code>.
          </p>
        </div>
        <span className="font-mono text-xs text-slate-400 tabular-nums">
          {matches.length} total fixture{matches.length === 1 ? '' : 's'}
        </span>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-500/35 bg-red-500/10 px-4 py-3 text-xs text-red-300"
        >
          Failed to fetch matches: {error}
        </div>
      )}

      {loading && matches.length === 0 ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="h-32 animate-pulse rounded-xl border border-navy-700 bg-navy-900"
            />
          ))}
        </div>
      ) : (
        <div className="space-y-6">
          {groups.map((group) => {
            const Icon = group.icon;
            return (
              <section key={group.key} aria-labelledby={`group-${group.key}`}>
                <div className="mb-3 flex items-center gap-2">
                  <Icon
                    className={`h-4 w-4 ${
                      group.key === 'live' ? 'text-red-400' : 'text-slate-400'
                    }`}
                    aria-hidden="true"
                  />
                  <h2
                    id={`group-${group.key}`}
                    className="text-sm font-semibold text-slate-100"
                  >
                    {group.title}
                  </h2>
                  <span className="rounded bg-navy-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-400 tabular-nums">
                    {group.items.length}
                  </span>
                </div>

                {group.items.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-navy-700 bg-navy-900/50 px-4 py-6 text-xs text-slate-400">
                    {group.emptyText}
                  </div>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {group.items.map((m) => {
                      const meta = getMatchStatusMeta(m);
                      const active = m.id === selectedMatchId;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => onOpenMatch(m.id)}
                          className={`group flex flex-col justify-between rounded-xl border p-4 text-left transition ${
                            active
                              ? 'border-teal-400/60 bg-navy-850'
                              : 'border-navy-700 bg-navy-900 hover:border-navy-600'
                          }`}
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${meta.badgeClass}`}
                              >
                                <span
                                  className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`}
                                  aria-hidden="true"
                                />
                                {meta.label}
                              </span>
                              <span className="rounded border border-navy-700 bg-navy-800 px-1.5 py-0.5 text-[10px] font-medium text-slate-400">
                                {m.id === 'demo' ? 'Simulated Data' : `ID: ${m.id}`}
                              </span>
                            </div>

                            <h3 className="mt-3 text-base font-bold text-white">
                              {m.team_a}{' '}
                              <span className="font-normal text-slate-400">vs</span>{' '}
                              {m.team_b}
                            </h3>
                            <p className="mt-1 text-xs text-slate-400">{m.title}</p>
                          </div>

                          <div className="mt-4 flex items-center justify-between border-t border-navy-800 pt-3 text-xs">
                            <span className="font-mono text-slate-400 tabular-nums">
                              Innings {m.current_innings} · Seq #{m.last_seq}
                            </span>
                            <span className="inline-flex items-center gap-1 font-semibold text-teal-400 transition group-hover:translate-x-0.5">
                              Open centre
                              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
