import { useState } from 'react';
import { Sparkles, Send, Loader2, Database } from 'lucide-react';
import { api } from '../api';

const QUICK_CHIPS = [
  'Who is the top scorer?',
  'What is the current run rate?',
  'Who took the most wickets?',
  'How many extras have been conceded?',
  'What happened on the last ball?',
];

export function AskTab({ matchId }) {
  const [question, setQuestion] = useState('');
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const ask = async (promptText) => {
    const q = promptText.trim();
    if (!q || loading) return;

    setLoading(true);
    setError(null);
    setQuestion('');

    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setHistory((prev) => [...prev, { id, question: q, answer: null }]);

    try {
      const res = await api.askMatch(matchId, q);
      setHistory((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, answer: res.answer } : item
        )
      );
    } catch (err) {
      setError(err.message || 'Could not query match stats');
      setHistory((prev) =>
        prev.map((item) =>
          item.id === id
            ? { ...item, answer: 'Sorry, unable to fetch an answer right now.' }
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
    <div className="flex flex-col rounded-2xl border border-pitch-700 bg-pitch-900/95 shadow-sm">
      <div className="flex items-center justify-between border-b border-pitch-700/80 px-4 py-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-white">
            <Sparkles className="h-4 w-4 text-turf-400" aria-hidden="true" />
            Ask the Match
          </h2>
          <p className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-400">
            <Database className="h-3 w-3 text-emerald-400" aria-hidden="true" />
            Strictly grounded in live SQL match aggregations
          </p>
        </div>
      </div>

      {/* Quick chips */}
      <div className="border-b border-pitch-800 px-4 py-2.5">
        <div
          className="flex flex-wrap gap-1.5"
          role="group"
          aria-label="Quick match questions"
        >
          {QUICK_CHIPS.map((chip) => (
            <button
              key={chip}
              type="button"
              disabled={loading}
              onClick={() => void ask(chip)}
              className="rounded-full border border-pitch-700 bg-pitch-800/80 px-2.5 py-1 text-[11px] font-medium text-slate-200 transition hover:border-turf-500/50 hover:text-turf-400 disabled:opacity-50"
            >
              {chip}
            </button>
          ))}
        </div>
      </div>

      {/* Q&A Transcript */}
      <div
        className="h-[310px] overflow-y-auto px-4 py-3 space-y-3 sm:h-[360px]"
        aria-live="polite"
      >
        {history.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center px-4">
            <Sparkles className="mb-2 h-7 w-7 text-turf-400/60" aria-hidden="true" />
            <p className="text-sm font-medium text-slate-300">
              Ask any stat about this live match
            </p>
            <p className="mt-1 max-w-xs text-xs text-slate-500">
              Powered by live SQL snapshots only — if the match data cannot answer
              it, AI refuses to guess.
            </p>
          </div>
        ) : (
          history.map((item) => (
            <div key={item.id} className="space-y-1.5">
              <div className="flex justify-end">
                <div className="max-w-[85%] rounded-2xl rounded-br-md border border-pitch-700 bg-pitch-800 px-3.5 py-2 text-sm text-white">
                  {item.question}
                </div>
              </div>
              <div className="flex justify-start">
                <div className="max-w-[90%] rounded-2xl rounded-bl-md border border-turf-500/30 bg-turf-500/10 px-3.5 py-2 text-sm text-slate-100">
                  {item.answer ? (
                    item.answer
                  ) : (
                    <span className="inline-flex items-center gap-2 text-xs text-slate-400">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-turf-400" aria-hidden="true" />
                      Querying SQL scorecard snapshot...
                    </span>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="mx-3 mb-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300"
        >
          {error}
        </div>
      )}

      {/* Prompt input */}
      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 border-t border-pitch-700/80 p-3"
      >
        <label htmlFor="ask-input" className="sr-only">
          Ask a question about the current match
        </label>
        <input
          id="ask-input"
          type="text"
          maxLength={300}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="e.g. Who is the top scorer?"
          className="flex-1 rounded-xl border border-pitch-700 bg-pitch-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-turf-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading || !question.trim()}
          aria-label="Ask AI"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-turf-500 text-pitch-950 transition hover:bg-turf-400 disabled:opacity-50"
        >
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Send className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </form>
    </div>
  );
}
