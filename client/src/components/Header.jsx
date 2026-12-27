import {
  LayoutDashboard,
  Radio,
  Sparkles,
  Sun,
  Moon,
  User,
  LogOut,
  Zap,
  Shield,
  RefreshCw,
  WifiOff,
} from 'lucide-react';

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'matches', label: 'Live Matches', icon: Radio },
  { id: 'insights', label: 'AI Insights', icon: Sparkles },
];

const CONNECTION_META = {
  live: {
    label: 'Connected',
    shortLabel: 'Live',
    dot: 'bg-red-500 animate-pulse',
    pill: 'border-red-500/35 bg-red-500/10 text-red-400',
    icon: null,
  },
  reconnecting: {
    label: 'Reconnecting',
    shortLabel: 'Syncing',
    dot: 'bg-amber-400 animate-ping',
    pill: 'border-amber-500/35 bg-amber-500/10 text-amber-300',
    icon: RefreshCw,
  },
  offline: {
    label: 'Offline',
    shortLabel: 'Offline',
    dot: 'bg-slate-400',
    pill: 'border-navy-600 bg-navy-800 text-slate-300',
    icon: WifiOff,
  },
};

/**
 * Original geometric brand mark — cricket pitch oval with angled teal seam.
 */
function BrandMark() {
  return (
    <svg
      width="28"
      height="28"
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="28" height="28" rx="7" fill="rgb(var(--color-navy-850))" />
      <rect
        x="0.75"
        y="0.75"
        width="26.5"
        height="26.5"
        rx="6.25"
        stroke="rgb(var(--color-navy-700))"
        strokeWidth="1.5"
      />
      <circle cx="14" cy="14" r="7.25" stroke="rgb(var(--color-teal-400))" strokeWidth="1.8" />
      <path
        d="M10.5 8.5C12.8 11.4 12.8 16.6 10.5 19.5M17.5 8.5C15.2 11.4 15.2 16.6 17.5 19.5"
        stroke="rgb(var(--color-teal-400))"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Header({
  activeView,
  onNavigate,
  status,
  theme,
  onToggleTheme,
  user,
  onOpenAuth,
  onLogout,
  onSimulateBall,
  simulating,
}) {
  const conn = CONNECTION_META[status] || CONNECTION_META.offline;
  const ConnIcon = conn.icon;

  return (
    <header className="sticky top-0 z-40 border-b border-navy-700 bg-navy-950/95 backdrop-blur-sm">
      <div className="mx-auto flex h-14 max-w-[1360px] items-center justify-between gap-3 px-4 sm:px-6">
        {/* Brand + primary desktop nav */}
        <div className="flex items-center gap-6 min-w-0">
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className="flex items-center gap-2.5 text-left focus-visible:rounded-lg"
            aria-label="Krikbuzz Live home"
          >
            <BrandMark />
            <div className="leading-none">
              <span className="block text-sm font-bold tracking-tight text-white">
                Krikbuzz <span className="text-teal-400">Live</span>
              </span>
              <span className="hidden text-[10px] font-medium tracking-wide text-slate-400 sm:block">
                Match Intelligence
              </span>
            </div>
          </button>

          <nav
            className="hidden md:flex items-center gap-1"
            aria-label="Primary navigation"
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'bg-navy-800 text-teal-300 border border-navy-600'
                      : 'text-slate-300 hover:bg-navy-900 hover:text-white border border-transparent'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Status + Actions */}
        <div className="flex items-center gap-2 shrink-0">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold leading-none ${conn.pill}`}
            role="status"
            aria-live="polite"
            title={`Stream status: ${conn.label}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${conn.dot}`} aria-hidden="true" />
            {ConnIcon && (
              <ConnIcon
                className={`h-3 w-3 ${status === 'reconnecting' ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
            )}
            <span>{conn.shortLabel}</span>
          </span>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            aria-pressed={theme === 'light'}
            title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-navy-700 bg-navy-900 text-slate-300 transition hover:border-teal-400/50 hover:text-teal-300"
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          {user?.role === 'admin' && (
            <button
              type="button"
              onClick={onSimulateBall}
              disabled={simulating}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-xs font-semibold text-amber-300 transition hover:bg-amber-500/20 disabled:opacity-50"
              title="Bowls the next simulated delivery immediately (Admin)"
            >
              <Zap className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">
                {simulating ? 'Bowling…' : 'Next Ball'}
              </span>
            </button>
          )}

          {user ? (
            <div className="flex items-center gap-1.5">
              <div className="flex items-center gap-1.5 rounded-lg border border-navy-700 bg-navy-900 px-2.5 py-1.5 text-xs">
                {user.role === 'admin' ? (
                  <Shield className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                ) : (
                  <User className="h-3.5 w-3.5 text-teal-400" aria-hidden="true" />
                )}
                <span className="max-w-[78px] truncate font-medium text-slate-100 sm:max-w-[130px]">
                  {user.name}
                </span>
                <span className="hidden rounded bg-navy-800 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400 sm:inline">
                  {user.role}
                </span>
              </div>
              <button
                type="button"
                onClick={onLogout}
                aria-label="Log out"
                title="Log out"
                className="rounded-lg border border-navy-700 bg-navy-900 p-1.5 text-slate-400 transition hover:border-red-500/40 hover:text-red-400"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-400 px-3 py-1.5 text-xs font-bold text-navy-950 transition hover:bg-teal-300"
            >
              <User className="h-3.5 w-3.5" aria-hidden="true" />
              Sign in
            </button>
          )}
        </div>
      </div>

      {/* Compact mobile navigation row */}
      <nav
        className="flex md:hidden items-center gap-1 overflow-x-auto no-scrollbar border-t border-navy-800 px-4 py-1.5"
        aria-label="Mobile navigation"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                active
                  ? 'bg-navy-800 text-teal-300 border border-navy-600'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
