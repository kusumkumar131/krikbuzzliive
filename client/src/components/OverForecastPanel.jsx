import { useCallback, useEffect, useState } from 'react';
import { Trophy, Lock, CheckCircle2, Target, Loader2, LogIn } from 'lucide-react';
import { api } from '../api';

const BUCKETS = [
  { id: '0-5', label: '0–5', desc: 'Tight over / wicket' },
  { id: '6-10', label: '6–10', desc: 'Steady rotation' },
  { id: '11+', label: '11+', desc: 'High scoring' },
];

export function OverForecastPanel({
  matchId,
  summary,
  user,
  token,
  leaderboardSignal,
  onOpenAuth,
}) {
  const [selectedBucket, setSelectedBucket] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [leaderboard, setLeaderboard] = useState([]);
  const [myPredictions, setMyPredictions] = useState([]);
  const [loadingBoard, setLoadingBoard] = useState(true);

  const targetInnings = summary.nextPredictInnings;
  const targetOver = summary.nextPredictOver;
  const currentOverKey = `${summary.currentInnings}:${summary.currentOverNum}`;
  const isCurrentOverLocked = summary.startedOvers.has(currentOverKey);

  const existingPrediction = myPredictions.find(
    (p) => p.innings === targetInnings && p.over_num === targetOver
  );

  const fetchBoard = useCallback(async () => {
    try {
      const res = await api.getLeaderboard(matchId);
      setLeaderboard(Array.isArray(res?.leaderboard) ? res.leaderboard : []);
    } catch {
      // Keep previous state cleanly on transient failures
    } finally {
      setLoadingBoard(false);
    }
  }, [matchId]);

  const fetchMyPredictions = useCallback(async () => {
    if (!token) {
      setMyPredictions([]);
      return;
    }
    try {
      const res = await api.getMyPredictions(matchId, token);
      setMyPredictions(Array.isArray(res?.predictions) ? res.predictions : []);
    } catch {
      // Ignore quietly
    }
  }, [matchId, token]);

  useEffect(() => {
    setLoadingBoard(true);
    fetchBoard();
  }, [fetchBoard, leaderboardSignal]);

  useEffect(() => {
    fetchMyPredictions();
  }, [fetchMyPredictions, leaderboardSignal]);

  const handleSubmit = async () => {
    if (!selectedBucket) return;
    if (!user || !token) {
      onOpenAuth();
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await api.submitPrediction(
        matchId,
        {
          innings: targetInnings,
          over: targetOver,
          bucket: selectedBucket,
        },
        token
      );
      if (res?.prediction) {
        setMyPredictions((prev) => [res.prediction, ...prev]);
      }
      setFeedback({
        type: 'success',
        text: `Forecast saved: ${selectedBucket} runs for Inn ${targetInnings}, Over ${targetOver + 1}.`,
      });
      setSelectedBucket(null);
      fetchBoard();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.message || 'Could not submit forecast',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      className="rounded-xl border border-navy-700 bg-navy-900"
      aria-labelledby="forecast-heading"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-navy-800 px-4 py-3">
        <div className="flex items-center gap-2">
          <Target className="h-4 w-4 text-teal-400" aria-hidden="true" />
          <h2 id="forecast-heading" className="text-sm font-bold text-white">
            Over {targetOver + 1} Run Forecast
          </h2>
        </div>
        <span className="rounded border border-navy-700 bg-navy-800 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
          Analysis · Not Betting
        </span>
      </div>

      <div className="space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
          <span>
            Innings {targetInnings} · Exact:{' '}
            <strong className="text-teal-400">10 pts</strong> · Adjacent:{' '}
            <strong className="text-slate-200">3 pts</strong>
          </span>
          {isCurrentOverLocked && (
            <span className="inline-flex items-center gap-1 rounded border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 font-semibold text-amber-300">
              <Lock className="h-3 w-3" aria-hidden="true" />
              Ov {summary.currentOverNum + 1} locked
            </span>
          )}
        </div>

        {existingPrediction ? (
          <div className="flex items-center gap-2.5 rounded-lg border border-teal-400/35 bg-teal-400/10 px-3 py-2.5">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-400" aria-hidden="true" />
            <div>
              <p className="text-xs font-semibold text-white">
                Submitted: {existingPrediction.bucket} runs
              </p>
              <p className="text-[11px] text-slate-300">
                Scores automatically after the 6th legal ball of Over {targetOver + 1}.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div
              className="grid grid-cols-3 gap-2"
              role="radiogroup"
              aria-label={`Runs bucket forecast for innings ${targetInnings}, over ${targetOver + 1}`}
            >
              {BUCKETS.map((b) => {
                const active = selectedBucket === b.id;
                return (
                  <button
                    key={b.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => {
                      setSelectedBucket(b.id);
                      setFeedback(null);
                    }}
                    className={`flex flex-col items-center rounded-lg border px-2 py-2.5 text-center transition ${
                      active
                        ? 'border-teal-400 bg-teal-400/15 text-white'
                        : 'border-navy-700 bg-navy-950/60 text-slate-300 hover:border-navy-600'
                    }`}
                  >
                    <span className="font-mono text-sm font-bold">{b.label}</span>
                    <span className="mt-0.5 text-[10px] leading-tight text-slate-400">
                      {b.desc}
                    </span>
                  </button>
                );
              })}
            </div>

            {feedback && (
              <div
                role="alert"
                className={`rounded-lg border px-3 py-2 text-xs ${
                  feedback.type === 'success'
                    ? 'border-teal-400/35 bg-teal-400/10 text-teal-200'
                    : 'border-red-500/35 bg-red-500/10 text-red-300'
                }`}
              >
                {feedback.text}
              </div>
            )}

            {user ? (
              <button
                type="button"
                disabled={!selectedBucket || submitting}
                onClick={handleSubmit}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-teal-400 py-2 text-xs font-bold text-navy-950 transition hover:bg-teal-300 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                )}
                Submit Estimate for Over {targetOver + 1}
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-teal-400/40 bg-teal-400/10 py-2 text-xs font-semibold text-teal-300 transition hover:bg-teal-400/20"
              >
                <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                Sign in to submit estimates
              </button>
            )}
          </div>
        )}

        {/* Recent user picks */}
        {myPredictions.length > 0 && (
          <div className="border-t border-navy-800 pt-3">
            <h3 className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Your Recent Estimates
            </h3>
            <div className="flex flex-wrap gap-1.5">
              {myPredictions.slice(0, 6).map((p) => (
                <span
                  key={`${p.innings}-${p.over_num}`}
                  className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[10px] ${
                    p.points_awarded === 10
                      ? 'border-teal-400/40 bg-teal-400/15 text-teal-300'
                      : p.points_awarded === 3
                        ? 'border-amber-400/35 bg-amber-400/10 text-amber-300'
                        : p.points_awarded === 0
                          ? 'border-navy-700 bg-navy-800 text-slate-400'
                          : 'border-sky-400/35 bg-sky-400/10 text-sky-300'
                  }`}
                >
                  <span>
                    I{p.innings}·O{p.over_num + 1} {p.bucket}
                  </span>
                  <strong>
                    {p.points_awarded !== null && p.points_awarded !== undefined
                      ? `+${p.points_awarded}`
                      : 'Pending'}
                  </strong>
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Compact Leaderboard */}
        <div className="border-t border-navy-800 pt-3">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-300">
              <Trophy className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              Analyst Leaderboard
            </h3>
            <span className="text-[10px] text-slate-400">Live rankings</span>
          </div>

          {loadingBoard ? (
            <div className="space-y-1.5" aria-busy="true">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-8 animate-pulse rounded bg-navy-800" />
              ))}
            </div>
          ) : leaderboard.length === 0 ? (
            <p className="rounded-lg border border-dashed border-navy-700 py-4 text-center text-[11px] text-slate-400">
              No estimates scored yet for this match.
            </p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-navy-800 text-[10px] uppercase tracking-wider text-slate-400">
                  <th className="py-1.5 pr-2 font-semibold w-10">#</th>
                  <th className="py-1.5 px-2 font-semibold">Participant</th>
                  <th className="py-1.5 pl-2 text-right font-semibold">Pts</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-navy-800/70">
                {leaderboard.slice(0, 8).map((row, idx) => {
                  const isMe = user?.id === row.id;
                  return (
                    <tr key={row.id} className={isMe ? 'bg-teal-400/5' : ''}>
                      <td className="py-1.5 pr-2 font-mono text-[11px] font-semibold text-slate-400 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="py-1.5 px-2 font-medium text-slate-100 truncate max-w-[140px]">
                        {row.name}
                        {isMe && (
                          <span className="ml-1.5 rounded bg-teal-400/15 px-1 py-0.5 text-[9px] font-semibold text-teal-300">
                            You
                          </span>
                        )}
                      </td>
                      <td className="py-1.5 pl-2 text-right font-mono font-bold text-teal-400 tabular-nums">
                        {row.points}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </section>
  );
}
