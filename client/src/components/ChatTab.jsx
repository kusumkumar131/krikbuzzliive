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
  const [error, setError] = useState(null);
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
      setError({ kind: 'generic', text: 'Enter a message before sending.' });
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
            'Limit reached: max 5 messages per 10 seconds (HTTP 429).',
        });
      } else if (err.status === 422) {
        setError({
          kind: '422',
          text:
            err.message ||
            'Message blocked by moderation policy (HTTP 422). Keep discussion respectful.',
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
    <div className="flex flex-col rounded-xl border border-navy-700 bg-navy-900">
      <div className="flex items-center justify-between border-b border-navy-800 px-4 py-3">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-bold text-white">
            <MessageSquare className="h-4 w-4 text-teal-400" aria-hidden="true" />
            Supporter Discussion
          </h3>
          <p className="text-[11px] text-slate-400">
            AI moderated · Rate limit: 5 messages per 10s
          </p>
        </div>
        <span className="font-mono text-[11px] text-slate-400 tabular-nums">
          {messages.length} msgs
        </span>
      </div>

      <div
        className="h-[340px] overflow-y-auto px-4 py-3 space-y-2.5 sm:h-[380px]"
        role="log"
        aria-live="polite"
        aria-label="Live discussion messages"
      >
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center text-xs text-slate-400">
            <MessageSquare className="mb-2 h-6 w-6 text-slate-600" aria-hidden="true" />
            <p>No messages yet. Start the match discussion.</p>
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
                  className={`max-w-[85%] rounded-xl px-3 py-2 text-xs leading-relaxed border ${
                    isMe
                      ? 'bg-teal-400/10 border-teal-400/30 text-slate-100'
                      : 'bg-navy-850 border-navy-700 text-slate-100'
                  }`}
                >
                  <div className="mb-0.5 flex items-center gap-1.5 text-[10px]">
                    <span
                      className={`font-semibold ${
                        msg.user_role === 'admin'
                          ? 'text-amber-300'
                          : isMe
                            ? 'text-teal-300'
                            : 'text-sky-300'
                      }`}
                    >
                      {msg.user_name || 'Fan'}
                    </span>
                    {msg.user_role === 'admin' && (
                      <span className="rounded bg-amber-500/15 px-1 text-[9px] font-bold uppercase text-amber-300">
                        Admin
                      </span>
                    )}
                    <span className="font-mono text-slate-500">
                      {formatTime(msg.created_at)}
                    </span>
                  </div>
                  <p className="break-words">{msg.text}</p>
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {error && (
        <div
          role="alert"
          className={`mx-3 mb-2 flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
            error.kind === '429'
              ? 'border-amber-500/35 bg-amber-500/10 text-amber-200'
              : 'border-red-500/35 bg-red-500/10 text-red-300'
          }`}
        >
          {error.kind === '429' ? (
            <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
          ) : (
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-400" aria-hidden="true" />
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

      <div className="border-t border-navy-800 p-3">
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
              placeholder="Share your match take…"
              className="flex-1 min-w-0 rounded-lg border border-navy-700 bg-navy-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-teal-400 focus:outline-none"
            />
            <span className="hidden font-mono text-[10px] text-slate-500 sm:inline tabular-nums">
              {text.length}/400
            </span>
            <button
              type="submit"
              disabled={sending || !text.trim()}
              aria-label="Send chat message"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-400 text-navy-950 transition hover:bg-teal-300 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </form>
        ) : (
          <button
            type="button"
            onClick={onOpenAuth}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-teal-400/40 bg-teal-400/10 py-2 text-xs font-semibold text-teal-300 transition hover:bg-teal-400/20"
          >
            <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
            Sign in to join the discussion
          </button>
        )}
      </div>
    </div>
  );
}
