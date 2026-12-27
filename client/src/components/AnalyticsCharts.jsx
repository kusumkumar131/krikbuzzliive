/**
 * Accessible, zero-dependency inline SVG & CSS analytics charts
 * built strictly from real match ball-by-ball records.
 */

export function OverByOverChart({ oversList, height = 132 }) {
  if (!oversList || oversList.length === 0) {
    return (
      <div className="flex h-28 items-center justify-center rounded-lg border border-dashed border-navy-700 bg-navy-950/40 text-xs text-slate-400">
        No overs bowled yet in this innings.
      </div>
    );
  }

  const maxRuns = Math.max(12, ...oversList.map((o) => o.runs));
  const chartHeight = height;

  return (
    <div
      className="w-full overflow-x-auto no-scrollbar"
      role="img"
      aria-label={`Over by over runs chart showing ${oversList.length} overs, highest over ${maxRuns} runs`}
    >
      <div className="flex min-w-max items-end gap-2 px-1 pt-5 pb-1" style={{ minHeight: chartHeight + 36 }}>
        {oversList.map((ov) => {
          const pct = Math.max(6, Math.round((ov.runs / maxRuns) * 100));
          const hasWicket = ov.wickets > 0;
          return (
            <div
              key={ov.overNum}
              className="group flex w-8 flex-col items-center gap-1"
              title={`Over ${ov.overNum + 1} (${ov.bowler}): ${ov.runs} runs, ${ov.wickets} wicket(s)`}
            >
              {/* Wicket dots */}
              <div className="flex h-3 items-center justify-center gap-0.5">
                {hasWicket &&
                  Array.from({ length: Math.min(3, ov.wickets) }).map((_, i) => (
                    <span
                      key={i}
                      className="h-2 w-2 rounded-full bg-red-500"
                      aria-label="Wicket fell in this over"
                    />
                  ))}
              </div>

              {/* Run count above bar */}
              <span className="font-mono text-[10px] font-semibold text-slate-300 tabular-nums">
                {ov.runs}
              </span>

              {/* Bar track */}
              <div
                className="flex w-5 items-end rounded-t bg-navy-800/80 overflow-hidden"
                style={{ height: chartHeight - 28 }}
              >
                <div
                  className={`w-full rounded-t transition-all duration-300 ${
                    ov.runs >= 11
                      ? 'bg-teal-400'
                      : hasWicket
                        ? 'bg-red-500/80'
                        : 'bg-teal-500/55'
                  }`}
                  style={{ height: `${pct}%` }}
                />
              </div>

              {/* Over index label */}
              <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                {ov.overNum + 1}
              </span>
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-4 text-[10px] text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-sm bg-teal-400" />
          11+ run over
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-sm bg-teal-500/55" />
          Standard over
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-red-500" />
          Wicket
        </span>
      </div>
    </div>
  );
}

export function ScoringBreakdownBar({ analytics }) {
  const totalRuns = analytics?.runs || 0;
  if (totalRuns === 0) {
    return (
      <p className="text-xs text-slate-400">
        Run distribution will appear after the first scoring delivery.
      </p>
    );
  }

  const run123 =
    (analytics.singles || 0) * 1 +
    (analytics.doubles || 0) * 2 +
    (analytics.triples || 0) * 3;
  const run4 = (analytics.fours || 0) * 4;
  const run6 = (analytics.sixes || 0) * 6;
  const runExtras = analytics.extras || 0;

  const segments = [
    { key: '123', label: '1s–3s', runs: run123, color: 'bg-slate-400' },
    { key: '4s', label: 'Fours', runs: run4, color: 'bg-sky-400' },
    { key: '6s', label: 'Sixes', runs: run6, color: 'bg-teal-400' },
    { key: 'ex', label: 'Extras', runs: runExtras, color: 'bg-amber-400' },
  ];

  return (
    <div className="space-y-2.5">
      <div
        className="flex h-2.5 w-full overflow-hidden rounded-full bg-navy-800"
        role="img"
        aria-label={`Scoring breakdown out of ${totalRuns} runs`}
      >
        {segments.map((seg) => {
          const width = (seg.runs / totalRuns) * 100;
          if (width <= 0) return null;
          return (
            <div
              key={seg.key}
              className={`${seg.color} transition-all duration-300`}
              style={{ width: `${width}%` }}
              title={`${seg.label}: ${seg.runs} runs (${Math.round(width)}%)`}
            />
          );
        })}
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {segments.map((seg) => {
          const pct = Math.round((seg.runs / totalRuns) * 100);
          return (
            <div
              key={seg.key}
              className="flex items-center justify-between rounded-lg border border-navy-800 bg-navy-950/60 px-2.5 py-1.5 text-[11px]"
            >
              <span className="inline-flex items-center gap-1.5 text-slate-300">
                <span className={`h-2 w-2 rounded-full ${seg.color}`} aria-hidden="true" />
                {seg.label}
              </span>
              <span className="font-mono font-semibold text-white tabular-nums">
                {seg.runs}{' '}
                <span className="text-[10px] font-normal text-slate-400">{pct}%</span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
