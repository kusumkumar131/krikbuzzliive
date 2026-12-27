import { useEffect, useRef, useState } from 'react';
import { Send, ShieldAlert, Clock, LogIn, MessageSquare } from 'lucide-react';
import { api } from '../api';

function formatTime(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function ChatTab({ matchId, messages, user, token, onOpenAuth }) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null); // { kind: '429' | '422' | 'generic', text }
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages.length]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!user || !token) {
      onOpenAuth();
      return;
    }

    const trimmed = text.trim();
    if (!trimmed) {
      setError({ kind: 'generic', text: 'Please enter a message before sending.' });
      return;
    }

    setSending(true);
    setError(null);

    try {
      await api.sendChat(matchId, trimmed, token);
      setText('');
    } catch (err) {
      if (err.status === 429) {
        setError({
          kind: '429',
          text:
            err.message ||
            'Slow down! Limit is 5 messages per 10 seconds (HTTP 429).',
        });
      } else if (err.status === 422) {
        setError({
          kind: '422',
          text:
            err.message ||
            'Your message was blocked by AI moderation (HTTP 422). Keep it respectful.',
        });
      } else {
        setError({
          kind: 'generic',
          text: err.message || 'Failed to send message.',
        });
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex flex-col rounded-2xl border border-pitch-700 bg-pitch-900/95 shadow-sm">
      <div className="flex items-center justify-between border-b border-pitch-700/80 px-4 py-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-white">
            <MessageSquare className="h-4 w-4 text-turf-400" aria-hidden="true" />
            Live Fan Chat
          </h2>
          <p className="text-[11px] text-slate-400">
            AI moderated · Max 5 messages per 10 seconds
          </p>
        </div>
        <span className="font-mono text-[11px] text-slate-500 tabular-nums">
          {messages.length} msgs
        </span>
      </div>

      {/* Messages area */}
      <div
        className="h-[360px] overflow-y-auto px-4 py-3 space-y-2.5 sm:h-[420px]"
        role="log"
        aria-live="polite"
        aria-label="Live fan chat messages"
      >
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center text-xs text-slate-500">
            <MessageSquare className="mb-2 h-6 w-6 opacity-50" aria-hidden="true" />
            <p>No chat messages yet. Say hello to the crowd!</p>
          </div>
        ) : (
          messages.map((msg) => {
            const isMe = user?.id === msg.user_id;
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm ${
                    isMe
                      ? 'rounded-br-md bg-turf-500/20 text-emerald-50 border border-turf-500/30'
                      : 'rounded-bl-md bg-pitch-800 text-slate-100 border border-pitch-700/80'
                  }`}
                >
                  <div className="mb-0.5 flex items-center gap-1.5 text-[11px]">
                    <span
                      className={`font-semibold ${
                        msg.user_role === 'admin'
                          ? 'text-amber-300'
                          : isMe
                            ? 'text-turf-400'
                            : 'text-sky-300'
                      }`}
                    >
                      {msg.user_name || 'Fan'}
                    </span>
                    {msg.user_role === 'admin' && (
                      <span className="rounded bg-amber-500/20 px-1 py-0.2 text-[9px] font-bold uppercase text-amber-300">
                        Admin
                      </span>
                    )}
                    <span className="font-mono text-[10px] text-slate-500">
                      {formatTime(msg.created_at)}
                    </span>
                  </div>
                  <p className="break-words leading-snug">{msg.text}</p>
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Inline error banner for 429 / 422 */}
      {error && (
        <div
          role="alert"
          className={`mx-3 mb-2 flex items-start gap-2 rounded-xl border px-3 py-2 text-xs ${
            error.kind === '429'
              ? 'border-amber-500/40 bg-amber-500/10 text-amber-200'
              : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
          }`}
        >
          {error.kind === '429' ? (
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
          ) : (
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" aria-hidden="true" />
          )}
          <div>
            <span className="font-semibold">
              {error.kind === '429'
                ? 'Rate limited (429): '
                : error.kind === '422'
                  ? 'Moderation block (422): '
                  : 'Error: '}
            </span>
            <span>{error.text}</span>
          </div>
        </div>
      )}

      {/* Composer */}
      <div className="border-t border-pitch-700/80 p-3">
        {user ? (
          <form onSubmit={handleSubmit} className="flex items-center gap-2">
            <label htmlFor="chat-input" className="sr-only">
              Write a chat message
            </label>
            <input
              id="chat-input"
              type="text"
              maxLength={400}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="React to the match..."
              className="flex-1 rounded-xl border border-pitch-700 bg-pitch-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-turf-500 focus:outline-none"
            />
            <span className="hidden font-mono text-[10px] text-slate-500 sm:inline tabular-nums">
              {text.length}/400
            </span>
            <button
              type="submit"
              disabled={sending || !text.trim()}
              aria-label="Send message"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-turf-500 text-pitch-950 transition hover:bg-turf-400 disabled:opacity-50"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>
        ) : (
          <button
            type="button"
            onClick={onOpenAuth}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-turf-500/40 bg-turf-500/15 py-2.5 text-sm font-semibold text-turf-400 transition hover:bg-turf-500/25"
          >
            <LogIn className="h-4 w-4" aria-hidden="true" />
            Sign in to join the live chat
          </button>
        )}
      </div>
    </div>
  );
}
