import { useMemo, useState } from 'react';
import { Sparkles, AlertCircle, Activity } from 'lucide-react';
import { formatBallLabel, getBallOutcome } from '../utils/cricket';

const FILTERS = [
  { id: 'all', label: 'All balls' },
  { id: 'boundary', label: '4s & 6s' },
  { id: 'wicket', label: 'Wickets' },
];

export function FeedTab({ balls, loading, error }) {
  const [filter, setFilter] = useState('all');

  const orderedBalls = useMemo(() => {
    const reversed = [...balls].reverse();
    if (filter === 'all') return reversed;
    return reversed.filter((b) => getBallOutcome(b).category === filter);
  }, [balls, filter]);

  if (loading && balls.length === 0) {
    return (
      <div className="space-y-3" aria-busy="true" aria-label="Loading ball feed">
        {[1, 2, 3, 4].map((n) => (
          <div
            key={n}
            className="h-24 animate-pulse rounded-xl border border-pitch-700/60 bg-pitch-900/80"
          />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Filter pills */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5" role="group" aria-label="Filter deliveries">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              aria-pressed={filter === f.id}
              className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                filter === f.id
                  ? 'border-turf-500/60 bg-turf-500/20 text-turf-400'
                  : 'border-pitch-700 bg-pitch-900 text-slate-400 hover:text-slate-200'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <span className="font-mono text-[11px] text-slate-500 tabular-nums">
          {orderedBalls.length} ball{orderedBalls.length === 1 ? '' : 's'}
        </span>
      </div>

      {/* Empty state */}
      {orderedBalls.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-pitch-700 bg-pitch-900/60 px-4 py-10 text-center">
          <Activity className="mx-auto mb-2 h-7 w-7 text-slate-500" aria-hidden="true" />
          <p className="text-sm font-medium text-slate-300">
            {filter === 'all'
              ? 'Waiting for the next delivery...'
              : 'No matching deliveries yet.'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {filter === 'all'
              ? 'The live simulator bowls automatically every 3 seconds.'
              : 'Try switching back to All balls.'}
          </p>
        </div>
      ) : (
        <ul className="space-y-2.5" aria-label="Ball-by-ball commentary feed">
          {orderedBalls.map((ball) => {
            const outcome = getBallOutcome(ball);
            return (
              <li
                key={ball.seq}
                className={`animate-ball-in rounded-xl border border-pitch-700/80 border-l-4 ${outcome.accentClass} bg-pitch-900/95 p-3 shadow-sm transition hover:border-pitch-600`}
              >
                <div className="flex items-start gap-3">
                  {/* Over.Ball & Outcome Pill */}
                  <div className="flex w-12 shrink-0 flex-col items-center gap-1.5 pt-0.5">
                    <span
                      className={`inline-flex h-8 min-w-[36px] items-center justify-center rounded-lg border px-1.5 font-mono text-sm font-extrabold ${outcome.pillClass}`}
                      aria-label={outcome.longLabel}
                    >
                      {outcome.label}
                    </span>
                    <span className="font-mono text-[10px] font-semibold text-slate-400 tabular-nums">
                      {formatBallLabel(ball)}
                    </span>
                  </div>

                  {/* Delivery details + async AI commentary */}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-xs font-semibold text-slate-200">
                        <span className="text-slate-400">{ball.bowler}</span>{' '}
                        <span className="text-pitch-600">to</span>{' '}
                        <span className="text-white">{ball.batter}</span>
                      </p>
                      <span className="shrink-0 font-mono text-[10px] text-slate-500 tabular-nums">
                        #{ball.seq} · Inn {ball.innings}
                      </span>
                    </div>

                    {ball.commentary ? (
                      <p className="mt-1.5 text-sm leading-relaxed text-slate-200">
                        {ball.commentary}
                      </p>
                    ) : (
                      <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs italic text-slate-500">
                        <Sparkles
                          className="h-3.5 w-3.5 animate-pulse text-turf-400/70"
                          aria-hidden="true"
                        />
                        Generating live AI commentary...
                      </p>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
