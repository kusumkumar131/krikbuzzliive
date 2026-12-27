import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  ListOrdered,
  MessageSquare,
  Table2,
  AlertCircle,
  Sparkles,
} from 'lucide-react';
import {
  computeInningsAnalytics,
  formatBallLabel,
  getBallOutcome,
} from '../utils/cricket';
import { OverByOverChart, ScoringBreakdownBar } from './AnalyticsCharts';
import { ChatTab } from './ChatTab';

const CENTRE_TABS = [
  { id: 'overview', label: 'Overview', icon: BarChart3 },
  { id: 'scorecard', label: 'Scorecard', icon: Table2 },
  { id: 'commentary', label: 'Commentary', icon: Activity },
  { id: 'overs', label: 'Overs', icon: ListOrdered },
  { id: 'chat', label: 'Chat', icon: MessageSquare },
];

const COMM_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'boundary', label: '4s & 6s' },
  { id: 'wicket', label: 'Wickets' },
  { id: 'extra', label: 'Extras' },
];

export function MatchCentre({
  match,
  matchId,
  balls,
  summary,
  loading,
  error,
  chatMessages,
  user,
  token,
  onOpenAuth,
}) {
  const [activeTab, setActiveTab] = useState('overview');
  const [selectedInnings, setSelectedInnings] = useState(summary.currentInnings);
  const [commFilter, setCommFilter] = useState('all');
  const tabRefs = useRef([]);

  // Keep selected innings synced to latest unless user inspects a prior innings
  useEffect(() => {
    setSelectedInnings(summary.currentInnings);
  }, [matchId, summary.currentInnings]);

  const analytics = useMemo(
    () => computeInningsAnalytics(match, balls, selectedInnings),
    [match, balls, selectedInnings]
  );

  const filteredCommentary = useMemo(() => {
    const rev = [...analytics.inningsBalls].reverse();
    if (commFilter === 'all') return rev;
    return rev.filter((b) => getBallOutcome(b).category === commFilter);
  }, [analytics.inningsBalls, commFilter]);

  const handleKeyDown = (e, idx) => {
    let next = null;
    if (e.key === 'ArrowRight') next = (idx + 1) % CENTRE_TABS.length;
    else if (e.key === 'ArrowLeft')
      next = (idx - 1 + CENTRE_TABS.length) % CENTRE_TABS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = CENTRE_TABS.length - 1;
    if (next !== null) {
      e.preventDefault();
      setActiveTab(CENTRE_TABS[next].id);
      tabRefs.current[next]?.focus();
    }
  };

  return (
    <section
      className="rounded-xl border border-navy-700 bg-navy-900 overflow-hidden"
      aria-label="Match centre"
    >
      {/* Tab header + innings selector */}
      <div className="flex flex-col gap-2 border-b border-navy-800 px-3 pt-2 sm:flex-row sm:items-center sm:justify-between sm:px-4">
        <div
          className="flex items-center gap-0.5 overflow-x-auto no-scrollbar"
          role="tablist"
          aria-label="Match centre views"
        >
          {CENTRE_TABS.map((tab, idx) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[idx] = el;
                }}
                type="button"
                role="tab"
                id={`mc-tab-${tab.id}`}
                aria-selected={active}
                aria-controls={`mc-panel-${tab.id}`}
                tabIndex={active ? 0 : -1}
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={(e) => handleKeyDown(e, idx)}
                className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-semibold transition ${
                  active
                    ? 'border-teal-400 text-teal-300'
                    : 'border-transparent text-slate-400 hover:text-slate-100'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {summary.availableInnings.length > 1 && activeTab !== 'chat' && (
          <div className="flex items-center gap-1 pb-2 sm:pb-0">
            <label htmlFor="innings-select" className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Innings
            </label>
            <select
              id="innings-select"
              value={selectedInnings}
              onChange={(e) => setSelectedInnings(Number(e.target.value))}
              className="rounded-md border border-navy-700 bg-navy-950 px-2 py-1 font-mono text-[11px] text-slate-200 focus:border-teal-400 focus:outline-none"
            >
              {summary.availableInnings.map((inn) => (
                <option key={inn} value={inn}>
                  Inn {inn}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Tab content */}
      <div
        className="p-4"
        role="tabpanel"
        id={`mc-panel-${activeTab}`}
        aria-labelledby={`mc-tab-${activeTab}`}
      >
        {error && (
          <div
            role="alert"
            className="mb-3 flex items-center gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-200"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {/* Loading skeleton */}
        {loading && balls.length === 0 && activeTab !== 'chat' ? (
          <div className="space-y-3" aria-busy="true">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-16 animate-pulse rounded-lg border border-navy-800 bg-navy-850"
              />
            ))}
          </div>
        ) : (
          <>
            {/* OVERVIEW TAB */}
            {activeTab === 'overview' && (
              <div className="space-y-5">
                {/* Over momentum chart */}
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                      Over-by-Over Runs
                    </h3>
                    <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                      {analytics.battingTeam} · {analytics.runs}/{analytics.wickets} ({analytics.overs} ov)
                    </span>
                  </div>
                  <div className="rounded-lg border border-navy-800 bg-navy-950/50 p-3">
                    <OverByOverChart oversList={analytics.oversList} height={124} />
                  </div>
                </div>

                {/* Scoring breakdown */}
                <div>
                  <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-300">
                    Scoring Breakdown
                  </h3>
                  <ScoringBreakdownBar analytics={analytics} />
                </div>

                {/* Key Events (wickets & boundaries) */}
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                      Recent Key Moments
                    </h3>
                    <span className="text-[11px] text-slate-400">
                      Boundaries &amp; wickets
                    </span>
                  </div>
                  {analytics.keyEvents.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-navy-700 py-5 text-center text-xs text-slate-400">
                      No boundaries or wickets recorded yet in Innings {analytics.innings}.
                    </p>
                  ) : (
                    <ul className="divide-y divide-navy-800 rounded-lg border border-navy-800 bg-navy-950/40">
                      {analytics.keyEvents.slice(0, 6).map((b) => {
                        const outcome = getBallOutcome(b);
                        return (
                          <li
                            key={b.seq}
                            className="flex items-start gap-3 px-3 py-2.5 text-xs"
                          >
                            <span
                              className={`inline-flex h-6 min-w-[28px] shrink-0 items-center justify-center rounded border px-1 font-mono text-[11px] font-bold ${outcome.pillClass}`}
                            >
                              {outcome.label}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-slate-100 truncate">
                                  {b.batter}{' '}
                                  <span className="font-normal text-slate-400">
                                    off {b.bowler}
                                  </span>
                                </span>
                                <span className="shrink-0 font-mono text-[10px] text-slate-400 tabular-nums">
                                  Ov {formatBallLabel(b)}
                                </span>
                              </div>
                              {b.commentary && (
                                <p className="mt-0.5 text-[11px] text-slate-400 line-clamp-2">
                                  {b.commentary}
                                </p>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>

                {/* Fall of Wickets */}
                {analytics.fallOfWickets.length > 0 && (
                  <div>
                    <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-300">
                      Fall of Wickets
                    </h3>
                    <div className="flex flex-wrap gap-1.5">
                      {analytics.fallOfWickets.map((fw) => (
                        <span
                          key={fw.seq}
                          className="rounded-md border border-red-500/25 bg-red-500/10 px-2 py-1 text-[11px] text-slate-200"
                          title={`${fw.batter} ${fw.wicketType} b ${fw.bowler}`}
                        >
                          <strong className="font-mono text-red-400 tabular-nums">
                            {fw.score}-{fw.wicketNum}
                          </strong>{' '}
                          <span className="text-slate-300">{fw.batter}</span>{' '}
                          <span className="font-mono text-[10px] text-slate-400">
                            ({fw.overLabel})
                          </span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* SCORECARD TAB */}
            {activeTab === 'scorecard' && (
              <div className="space-y-6">
                {/* Batting Table */}
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
                      {analytics.battingTeam} Batting
                    </h3>
                    <span className="font-mono text-xs text-slate-400 tabular-nums">
                      Extras: {analytics.extras} ({analytics.wides}wd, {analytics.noballs}nb)
                    </span>
                  </div>

                  {analytics.batters.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-navy-700 py-5 text-center text-xs text-slate-400">
                      No batting data yet for Innings {analytics.innings}.
                    </p>
                  ) : (
                    <div className="overflow-x-auto rounded-lg border border-navy-800">
                      <table className="w-full min-w-[460px] text-left text-xs">
                        <thead className="bg-navy-850 text-[10px] uppercase tracking-wider text-slate-400">
                          <tr>
                            <th className="py-2.5 pl-3 pr-2 font-semibold">Batter</th>
                            <th className="py-2.5 px-2 text-right font-semibold">R</th>
                            <th className="py-2.5 px-2 text-right font-semibold">B</th>
                            <th className="py-2.5 px-2 text-right font-semibold">4s</th>
                            <th className="py-2.5 px-2 text-right font-semibold">6s</th>
                            <th className="py-2.5 pl-2 pr-3 text-right font-semibold">SR</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-navy-800/80 bg-navy-950/30">
                          {analytics.batters.map((bat) => {
                            const isStriker =
                              selectedInnings === summary.currentInnings &&
                              analytics.lastBall?.batter === bat.name &&
                              !bat.isOut;
                            return (
                              <tr key={bat.name}>
                                <td className="py-2.5 pl-3 pr-2">
                                  <div className="font-semibold text-slate-100">
                                    {bat.name}
                                    {isStriker && (
                                      <span className="ml-1 text-teal-400" title="On strike">
                                        *
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[10px] text-slate-400">
                                    {bat.isOut
                                      ? `${bat.wicketType} b ${bat.dismissedBy}`
                                      : 'not out'}
                                  </div>
                                </td>
                                <td className="py-2.5 px-2 text-right font-mono font-bold text-white tabular-nums">
                                  {bat.runs}
                                </td>
                                <td className="py-2.5 px-2 text-right font-mono text-slate-300 tabular-nums">
                                  {bat.balls}
                                </td>
                                <td className="py-2.5 px-2 text-right font-mono text-sky-300 tabular-nums">
                                  {bat.fours}
                                </td>
                                <td className="py-2.5 px-2 text-right font-mono text-teal-300 tabular-nums">
                                  {bat.sixes}
                                </td>
                                <td className="py-2.5 pl-2 pr-3 text-right font-mono text-slate-300 tabular-nums">
                                  {bat.strikeRate}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                        <tfoot className="bg-navy-850/70 text-xs font-semibold">
                          <tr>
                            <td className="py-2 pl-3 pr-2 text-slate-200">Total</td>
                            <td colSpan={5} className="py-2 pl-2 pr-3 text-right font-mono text-white tabular-nums">
                              {analytics.runs}/{analytics.wickets}{' '}
                              <span className="font-normal text-slate-400">
                                ({analytics.overs} ov, RR {analytics.runRate})
                              </span>
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  )}
                </div>

                {/* Bowling Table */}
                <div>
                  <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-200">
                    {analytics.bowlingTeam} Bowling
                  </h3>

                  {analytics.bowlers.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-navy-700 py-5 text-center text-xs text-slate-400">
                      No bowling data yet for Innings {analytics.innings}.
                    </p>
                  ) : (
                    <div className="overflow-x-auto rounded-lg border border-navy-800">
                      <table className="w-full min-w-[460px] text-left text-xs">
                        <thead className="bg-navy-850 text-[10px] uppercase tracking-wider text-slate-400">
                          <tr>
                            <th className="py-2.5 pl-3 pr-2 font-semibold">Bowler</th>
                            <th className="py-2.5 px-2 text-right font-semibold">O</th>
                            <th className="py-2.5 px-2 text-right font-semibold">R</th>
                            <th className="py-2.5 px-2 text-right font-semibold">W</th>
                            <th className="py-2.5 px-2 text-right font-semibold">Econ</th>
                            <th className="py-2.5 pl-2 pr-3 text-right font-semibold">WD/NB</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-navy-800/80 bg-navy-950/30">
                          {analytics.bowlers.map((bw) => (
                            <tr key={bw.name}>
                              <td className="py-2.5 pl-3 pr-2 font-semibold text-slate-100">
                                {bw.name}
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono text-slate-300 tabular-nums">
                                {bw.overs}
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono text-slate-300 tabular-nums">
                                {bw.runs}
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono font-bold text-teal-300 tabular-nums">
                                {bw.wickets}
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono text-slate-200 tabular-nums">
                                {bw.economy}
                              </td>
                              <td className="py-2.5 pl-2 pr-3 text-right font-mono text-slate-400 tabular-nums">
                                {bw.wides}/{bw.noballs}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* COMMENTARY TAB */}
            {activeTab === 'commentary' && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div
                    className="flex flex-wrap items-center gap-1.5"
                    role="group"
                    aria-label="Filter commentary events"
                  >
                    {COMM_FILTERS.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setCommFilter(f.id)}
                        aria-pressed={commFilter === f.id}
                        className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition ${
                          commFilter === f.id
                            ? 'border-teal-400/50 bg-teal-400/15 text-teal-300'
                            : 'border-navy-700 bg-navy-950 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                  <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                    {filteredCommentary.length} ball{filteredCommentary.length === 1 ? '' : 's'}
                  </span>
                </div>

                {filteredCommentary.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-navy-700 py-10 text-center text-xs text-slate-400">
                    {commFilter === 'all'
                      ? 'Waiting for deliveries in this innings…'
                      : 'No deliveries match this filter yet.'}
                  </div>
                ) : (
                  <ul
                    className="divide-y divide-navy-800 rounded-lg border border-navy-800 bg-navy-950/30"
                    aria-label="Ball-by-ball commentary"
                  >
                    {filteredCommentary.map((ball) => {
                      const outcome = getBallOutcome(ball);
                      return (
                        <li
                          key={ball.seq}
                          className={`animate-ball-in flex items-start gap-3 border-l-2 ${outcome.accentClass} px-3 py-3`}
                        >
                          <div className="flex w-11 shrink-0 flex-col items-center gap-1">
                            <span
                              className={`inline-flex h-7 min-w-[30px] items-center justify-center rounded border px-1 font-mono text-xs font-bold ${outcome.pillClass}`}
                              aria-label={outcome.longLabel}
                            >
                              {outcome.label}
                            </span>
                            <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                              {formatBallLabel(ball)}
                            </span>
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="truncate font-semibold text-slate-100">
                                {ball.bowler}{' '}
                                <span className="font-normal text-slate-500">to</span>{' '}
                                {ball.batter}
                              </span>
                              <span className="shrink-0 font-mono text-[10px] text-slate-500 tabular-nums">
                                #{ball.seq}
                              </span>
                            </div>

                            {ball.commentary ? (
                              <p className="mt-1 text-xs leading-relaxed text-slate-300">
                                {ball.commentary}
                              </p>
                            ) : (
                              <p className="mt-1 inline-flex items-center gap-1.5 text-[11px] italic text-slate-400">
                                <Sparkles className="h-3 w-3 animate-pulse text-teal-400/70" aria-hidden="true" />
                                Generating commentary…
                              </p>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}

            {/* OVERS TIMELINE TAB */}
            {activeTab === 'overs' && (
              <div className="space-y-2.5">
                {analytics.oversList.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-navy-700 py-8 text-center text-xs text-slate-400">
                    Over-by-over timeline will populate once play begins.
                  </p>
                ) : (
                  [...analytics.oversList].reverse().map((ov) => (
                    <div
                      key={ov.overNum}
                      className="rounded-lg border border-navy-800 bg-navy-950/40 px-3.5 py-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <span className="rounded bg-navy-800 px-2 py-0.5 font-mono text-xs font-bold text-white tabular-nums">
                            Over {ov.overNum + 1}
                          </span>
                          <span className="text-xs font-medium text-slate-300">
                            {ov.bowler}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 font-mono text-xs tabular-nums">
                          {ov.wickets > 0 && (
                            <span className="rounded bg-red-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-red-400">
                              {ov.wickets} W
                            </span>
                          )}
                          <span className="font-bold text-teal-300">
                            {ov.runs} run{ov.runs === 1 ? '' : 's'}
                          </span>
                        </div>
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                        {ov.balls.map((b) => {
                          const outcome = getBallOutcome(b);
                          return (
                            <span
                              key={b.seq}
                              title={`${formatBallLabel(b)}: ${outcome.longLabel}`}
                              className={`inline-flex h-6 min-w-[26px] items-center justify-center rounded border px-1.5 font-mono text-[11px] font-bold ${outcome.pillClass}`}
                            >
                              {outcome.label}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* FAN CHAT TAB */}
            {activeTab === 'chat' && (
              <ChatTab
                matchId={matchId}
                messages={chatMessages}
                user={user}
                token={token}
                onOpenAuth={onOpenAuth}
              />
            )}
          </>
        )}
      </div>
    </section>
  );
}
