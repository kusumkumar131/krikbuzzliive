import { useCallback, useEffect, useState } from 'react';
import { Trophy, Lock, CheckCircle2, Target, Loader2, LogIn } from 'lucide-react';
import { api } from '../api';

const BUCKETS = [
  { id: '0-5', label: '0–5 runs', desc: 'Quiet over / wicket' },
  { id: '6-10', label: '6–10 runs', desc: 'Steady rotation' },
  { id: '11+', label: '11+ runs', desc: 'Big hitting over' },
];

export function PredictTab({
  matchId,
  summary,
  user,
  token,
  leaderboardSignal,
  onOpenAuth,
}) {
  const [selectedBucket, setSelectedBucket] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(null); // { type: 'success' | 'error', text }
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
      // Keep previous leaderboard state quietly on transient error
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
        text: `Locked in "${selectedBucket}" for Inn ${targetInnings}, Over ${targetOver + 1}!`,
      });
      setSelectedBucket(null);
      fetchBoard();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.message || 'Could not submit prediction',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Prediction Card */}
      <section
        className="rounded-2xl border border-pitch-700 bg-pitch-900/95 p-4 shadow-sm"
        aria-labelledby="predict-heading"
      >
        <div className="flex flex-wrap items-start justify-between gap-2 pb-3">
          <div>
            <h2
              id="predict-heading"
              className="flex items-center gap-2 text-base font-bold text-white"
            >
              <Target className="h-4 w-4 text-turf-400" aria-hidden="true" />
              Predict Over {targetOver + 1} Runs
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Innings {targetInnings} · Exact bucket:{' '}
              <span className="font-semibold text-turf-400">10 pts</span> · Adjacent:{' '}
              <span className="font-semibold text-amber-300">3 pts</span>
            </p>
          </div>

          {isCurrentOverLocked && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-300">
              <Lock className="h-3 w-3" aria-hidden="true" />
              Over {summary.currentOverNum + 1} locked
            </span>
          )}
        </div>

        {existingPrediction ? (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-3">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold text-emerald-200">
                  Prediction locked: {existingPrediction.bucket} runs
                </p>
                <p className="text-xs text-emerald-300/80">
                  Waiting for Over {targetOver + 1} (6 legal balls) to finish scoring.
                </p>
              </div>
            </div>
          </div>
        ) : (
          <>
            <div
              className="grid grid-cols-3 gap-2"
              role="radiogroup"
              aria-label={`Runs bucket for innings ${targetInnings}, over ${targetOver + 1}`}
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
                    className={`flex flex-col items-center rounded-xl border px-2 py-3 text-center transition ${
                      active
                        ? 'border-turf-400 bg-turf-500/20 text-white shadow-sm shadow-emerald-500/20'
                        : 'border-pitch-700 bg-pitch-950/70 text-slate-300 hover:border-pitch-600 hover:bg-pitch-800/70'
                    }`}
                  >
                    <span className="font-mono text-sm font-bold">{b.label}</span>
                    <span className="mt-1 text-[10px] leading-tight text-slate-400">
                      {b.desc}
                    </span>
                  </button>
                );
              })}
            </div>

            {feedback && (
              <div
                role="alert"
                className={`mt-3 rounded-xl border px-3 py-2 text-xs ${
                  feedback.type === 'success'
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                    : 'border-rose-500/40 bg-rose-500/10 text-rose-300'
                }`}
              >
                {feedback.text}
              </div>
            )}

            <div className="mt-3">
              {user ? (
                <button
                  type="button"
                  disabled={!selectedBucket || submitting}
                  onClick={handleSubmit}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-turf-500 py-2.5 text-sm font-bold text-pitch-950 transition hover:bg-turf-400 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {submitting && (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  )}
                  Lock Prediction for Over {targetOver + 1}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-turf-500/40 bg-turf-500/15 py-2.5 text-sm font-semibold text-turf-400 transition hover:bg-turf-500/25"
                >
                  <LogIn className="h-4 w-4" aria-hidden="true" />
                  Sign in to submit predictions
                </button>
              )}
            </div>
          </>
        )}

        {/* Recent user predictions */}
        {myPredictions.length > 0 && (
          <div className="mt-4 border-t border-pitch-700/70 pt-3">
            <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Your Recent Picks
            </h3>
            <div className="flex flex-wrap gap-1.5">
              {myPredictions.slice(0, 6).map((p) => (
                <span
                  key={`${p.innings}-${p.over_num}`}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 font-mono text-[11px] ${
                    p.points_awarded === 10
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                      : p.points_awarded === 3
                        ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                        : p.points_awarded === 0
                          ? 'border-slate-700 bg-slate-800/70 text-slate-400'
                          : 'border-sky-500/40 bg-sky-500/10 text-sky-300'
                  }`}
                >
                  <span>
                    I{p.innings}·O{p.over_num + 1}: {p.bucket}
                  </span>
                  <strong>
                    {p.points_awarded !== null && p.points_awarded !== undefined
                      ? `+${p.points_awarded}`
                      : '⏳'}
                  </strong>
                </span>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Live Leaderboard */}
      <section
        className="rounded-2xl border border-pitch-700 bg-pitch-900/95 p-4 shadow-sm"
        aria-labelledby="leaderboard-heading"
      >
        <div className="mb-3 flex items-center justify-between">
          <h2
            id="leaderboard-heading"
            className="flex items-center gap-2 text-base font-bold text-white"
          >
            <Trophy className="h-4 w-4 text-amber-400" aria-hidden="true" />
            Live Leaderboard
          </h2>
          <span className="text-[11px] text-slate-500">Auto-updates each over</span>
        </div>

        {loadingBoard ? (
          <div className="space-y-2">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-10 animate-pulse rounded-lg bg-pitch-800/80"
              />
            ))}
          </div>
        ) : leaderboard.length === 0 ? (
          <p className="rounded-xl border border-dashed border-pitch-700 py-6 text-center text-xs text-slate-400">
            No predictions yet — be the first to predict Over {targetOver + 1}!
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-pitch-700 text-[11px] uppercase tracking-wider text-slate-400">
                  <th className="py-2 pr-2 font-semibold w-12">Rank</th>
                  <th className="py-2 px-2 font-semibold">Fan</th>
                  <th className="py-2 pl-2 text-right font-semibold">Points</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-pitch-800">
                {leaderboard.map((row, idx) => {
                  const isMe = user?.id === row.id;
                  return (
                    <tr
                      key={row.id}
                      className={isMe ? 'bg-turf-500/10' : ''}
                    >
                      <td className="py-2.5 pr-2 font-mono text-xs font-bold tabular-nums">
                        {idx === 0 ? (
                          <span className="text-amber-300">🥇</span>
                        ) : idx === 1 ? (
                          <span className="text-slate-300">🥈</span>
                        ) : idx === 2 ? (
                          <span className="text-amber-600">🥉</span>
                        ) : (
                          <span className="text-slate-500">#{idx + 1}</span>
                        )}
                      </td>
                      <td className="py-2.5 px-2 font-medium text-slate-100">
                        {row.name}
                        {isMe && (
                          <span className="ml-1.5 rounded bg-turf-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-turf-400">
                            You
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pl-2 text-right font-mono font-bold text-turf-400 tabular-nums">
                        {row.points}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
