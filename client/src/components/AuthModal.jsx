import { useEffect, useState } from 'react';
import { X, Loader2, ShieldCheck } from 'lucide-react';
import { api } from '../api';

export function AuthModal({ isOpen, onClose, onAuthSuccess }) {
  const [mode, setMode] = useState('login'); // 'login' | 'signup'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    setError(null);
  }, [mode, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const res =
        mode === 'login'
          ? await api.login({ email, password })
          : await api.signup({ email, password, name });
      onAuthSuccess(res);
      setEmail('');
      setPassword('');
      setName('');
      onClose();
    } catch (err) {
      setError(err.message || 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemo = (demoEmail, demoPass) => {
    setMode('login');
    setEmail(demoEmail);
    setPassword(demoPass);
    setError(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-t-2xl border border-pitch-700 bg-pitch-900 p-5 shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-4">
          <div>
            <h2 id="auth-modal-title" className="text-lg font-bold text-white">
              {mode === 'login' ? 'Welcome back' : 'Create your fan account'}
            </h2>
            <p className="text-xs text-slate-400">
              Predict overs, climb the leaderboard, and join live fan chat.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close authentication modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-pitch-800 hover:text-white"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div
          className="mb-4 grid grid-cols-2 rounded-xl border border-pitch-700 bg-pitch-950 p-1"
          role="tablist"
          aria-label="Authentication mode"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            onClick={() => setMode('login')}
            className={`rounded-lg py-2 text-xs font-semibold transition ${
              mode === 'login'
                ? 'bg-pitch-800 text-white shadow'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Log in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signup'}
            onClick={() => setMode('signup')}
            className={`rounded-lg py-2 text-xs font-semibold transition ${
              mode === 'signup'
                ? 'bg-pitch-800 text-white shadow'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Sign up
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          {mode === 'signup' && (
            <div>
              <label
                htmlFor="auth-name"
                className="mb-1 block text-xs font-medium text-slate-300"
              >
                Display Name
              </label>
              <input
                id="auth-name"
                type="text"
                required
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Virat Fan"
                className="w-full rounded-xl border border-pitch-700 bg-pitch-950 px-3 py-2.5 text-sm text-white placeholder-slate-500 focus:border-turf-500 focus:outline-none"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="auth-email"
              className="mb-1 block text-xs font-medium text-slate-300"
            >
              Email Address
            </label>
            <input
              id="auth-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-xl border border-pitch-700 bg-pitch-950 px-3 py-2.5 text-sm text-white placeholder-slate-500 focus:border-turf-500 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="auth-password"
              className="mb-1 block text-xs font-medium text-slate-300"
            >
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={6}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Min. 6 characters"
              className="w-full rounded-xl border border-pitch-700 bg-pitch-950 px-3 py-2.5 text-sm text-white placeholder-slate-500 focus:border-turf-500 focus:outline-none"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-turf-500 py-2.5 text-sm font-bold text-pitch-950 transition hover:bg-turf-400 disabled:opacity-60"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            {mode === 'login' ? 'Log in' : 'Create account'}
          </button>
        </form>

        {/* Demo account shortcuts */}
        <div className="mt-4 rounded-xl border border-pitch-700/80 bg-pitch-950/70 p-3">
          <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 text-turf-400" aria-hidden="true" />
            Quick-fill seeded demo accounts
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => fillDemo('fan@krikbuzz.live', 'Fan@123')}
              className="rounded-lg border border-pitch-700 bg-pitch-800 px-2.5 py-1.5 text-left text-[11px] transition hover:border-turf-500/50"
            >
              <div className="font-semibold text-emerald-300">Demo Fan</div>
              <div className="truncate font-mono text-[10px] text-slate-400">
                fan@krikbuzz.live
              </div>
            </button>
            <button
              type="button"
              onClick={() => fillDemo('admin@krikbuzz.live', 'Admin@123')}
              className="rounded-lg border border-pitch-700 bg-pitch-800 px-2.5 py-1.5 text-left text-[11px] transition hover:border-amber-400/50"
            >
              <div className="font-semibold text-amber-300">Match Admin</div>
              <div className="truncate font-mono text-[10px] text-slate-400">
                admin@krikbuzz.live
              </div>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
