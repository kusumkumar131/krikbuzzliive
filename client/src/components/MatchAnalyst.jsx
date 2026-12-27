import { useMemo, useRef, useState, useEffect } from 'react';
import { MessageSquareCode, Send, Loader2, Database } from 'lucide-react';
import { api } from '../api';

export function MatchAnalyst({ matchId, match, summary, expanded = false }) {
  const [question, setQuestion] = useState('');
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const endRef = useRef(null);

  // Clear transcript cleanly when switching matches
  useEffect(() => {
    setHistory([]);
    setError(null);
  }, [matchId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [history.length]);

  const suggestions = useMemo(() => {
    const items = [
      'Who is the top scorer?',
      'What is the current run rate?',
      'Who has the most wickets?',
    ];
    if (summary?.currentAnalytics?.lastBall) {
      items.push('What happened on the last ball?');
    } else {
      items.push('How many extras have been conceded?');
    }
    return items;
  }, [summary?.currentAnalytics?.lastBall]);

  const ask = async (promptText) => {
    const q = promptText.trim();
    if (!q || loading) return;

    setLoading(true);
    setError(null);
    setQuestion('');

    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setHistory((prev) => [...prev, { id, question: q, answer: null, failed: false }]);

    try {
      const res = await api.askMatch(matchId, q);
      setHistory((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, answer: res.answer } : item
        )
      );
    } catch (err) {
      setError(err.message || 'Unable to reach Match Analyst');
      setHistory((prev) =>
        prev.map((item) =>
          item.id === id
            ? {
                ...item,
                failed: true,
                answer: 'Unable to retrieve an answer from the match API.',
              }
            : item
        )
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    void ask(question);
  };

  return (
    <section
      className="flex flex-col rounded-xl border border-navy-700 bg-navy-900"
      aria-labelledby="analyst-heading"
    >
      <div className="flex items-center justify-between gap-2 border-b border-navy-800 px-4 py-3">
        <div>
          <h2
            id="analyst-heading"
            className="flex items-center gap-2 text-sm font-bold text-white"
          >
            <MessageSquareCode className="h-4 w-4 text-teal-400" aria-hidden="true" />
            Match Analyst
          </h2>
          <p className="mt-0.5 flex items-center gap-1 text-[10px] text-slate-400">
            <Database className="h-3 w-3 text-teal-400/80" aria-hidden="true" />
            {match ? `${match.team_a} vs ${match.team_b}` : matchId} · SQL-grounded
          </p>
        </div>
        <span className="rounded border border-navy-700 bg-navy-800 px-2 py-0.5 text-[10px] font-medium text-slate-400">
          JSON Q&amp;A
        </span>
      </div>

      {/* Contextual suggestions */}
      <div className="border-b border-navy-800 px-4 py-2.5">
        <div
          className="flex flex-wrap gap-1.5"
          role="group"
          aria-label="Suggested match questions"
        >
          {suggestions.map((chip) => (
            <button
              key={chip}
              type="button"
              disabled={loading}
              onClick={() => void ask(chip)}
              className="rounded-md border border-navy-700 bg-navy-850 px-2 py-1 text-[11px] font-medium text-slate-300 transition hover:border-teal-400/50 hover:text-teal-300 disabled:opacity-50"
            >
              {chip}
            </button>
          ))}
        </div>
      </div>

      {/* Messages */}
      <div
        className={`overflow-y-auto px-4 py-3 space-y-3 ${
          expanded ? 'h-[360px]' : 'h-[240px]'
        }`}
        aria-live="polite"
      >
        {history.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center px-3">
            <p className="text-xs font-medium text-slate-300">
              Ask about batters, bowlers, run rate, or recent deliveries.
            </p>
            <p className="mt-1 text-[11px] text-slate-400">
              Answers are generated strictly from SQL match aggregations — replies
              refuse to guess when data is missing.
            </p>
          </div>
        ) : (
          history.map((item) => (
            <div key={item.id} className="space-y-1.5">
              <div className="flex justify-end">
                <p className="max-w-[88%] rounded-lg border border-navy-600 bg-navy-800 px-3 py-1.5 text-xs text-white">
                  {item.question}
                </p>
              </div>
              <div className="flex justify-start">
                <div
                  className={`max-w-[92%] rounded-lg border px-3 py-2 text-xs leading-relaxed ${
                    item.failed
                      ? 'border-red-500/35 bg-red-500/10 text-red-300'
                      : 'border-teal-400/25 bg-navy-950/70 text-slate-200'
                  }`}
                >
                  {item.answer ? (
                    item.answer
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-slate-400">
                      <Loader2
                        className="h-3.5 w-3.5 animate-spin text-teal-400"
                        aria-hidden="true"
                      />
                      Reading match snapshot…
                    </span>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
        <div ref={endRef} />
      </div>

      {error && (
        <div
          role="alert"
          className="mx-3 mb-2 rounded-lg border border-red-500/35 bg-red-500/10 px-3 py-1.5 text-[11px] text-red-300"
        >
          {error}
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 border-t border-navy-800 p-3"
      >
        <label htmlFor={`analyst-input-${expanded ? 'page' : 'rail'}`} className="sr-only">
          Ask Match Analyst a question
        </label>
        <input
          id={`analyst-input-${expanded ? 'page' : 'rail'}`}
          type="text"
          maxLength={300}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about this match…"
          className="flex-1 min-w-0 rounded-lg border border-navy-700 bg-navy-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-teal-400 focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading || !question.trim()}
          aria-label="Send question to Match Analyst"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-400 text-navy-950 transition hover:bg-teal-300 disabled:opacity-50"
        >
          {loading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>
      </form>
    </section>
  );
}
