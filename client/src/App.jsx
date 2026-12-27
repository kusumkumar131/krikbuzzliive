import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from './api';
import { useMatchSocket } from './hooks/useMatchSocket';
import { computeLiveSummary } from './utils/cricket';
import { Header } from './components/Header';
import { MatchSelectorStrip, MatchesDirectory } from './components/MatchSelector';
import { Scoreboard } from './components/Scoreboard';
import { MatchCentre } from './components/MatchCentre';
import { AIInsightsPanel, AIInsightsPage } from './components/AIInsightsPanel';
import { OverForecastPanel } from './components/OverForecastPanel';
import { MatchAnalyst } from './components/MatchAnalyst';
import { AuthModal } from './components/AuthModal';

const DEFAULT_MATCH_ID = 'demo';
const TOKEN_KEY = 'krikbuzz_token';
const USER_KEY = 'krikbuzz_user';
const THEME_KEY = 'krikbuzz_theme';
const STALE_THRESHOLD_MS = 12000;

function loadStoredTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    return saved === 'light' || saved === 'dark' ? saved : 'dark';
  } catch {
    return 'dark';
  }
}

function loadStoredUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export default function App() {
  const [activeView, setActiveView] = useState('dashboard'); // 'dashboard' | 'matches' | 'insights'
  const [theme, setTheme] = useState(loadStoredTheme);
  const [matches, setMatches] = useState([]);
  const [matchesLoading, setMatchesLoading] = useState(true);
  const [matchesError, setMatchesError] = useState(null);
  const [selectedMatchId, setSelectedMatchId] = useState(DEFAULT_MATCH_ID);

  const [authOpen, setAuthOpen] = useState(false);
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY) || '');
  const [user, setUser] = useState(loadStoredUser);
  const [chatMessages, setChatMessages] = useState([]);
  const [leaderboardSignal, setLeaderboardSignal] = useState(0);
  const [simulating, setSimulating] = useState(false);
  const [notice, setNotice] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Apply light/dark class on <html>, persist preference, and sync browser theme-color
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {}
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', theme === 'dark' ? '#0B1220' : '#F1F5F9');
    }
  }, [theme]);

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  // Tick every 5s so stale-data detection updates accurately
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 5000);
    return () => clearInterval(id);
  }, []);

  // Load real match list from GET /api/matches
  useEffect(() => {
    let active = true;
    setMatchesLoading(true);
    api
      .getMatches()
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res?.matches) ? res.matches : [];
        setMatches(list);
        setMatchesError(null);
        if (list.length > 0 && !list.some((m) => m.id === selectedMatchId)) {
          setSelectedMatchId(list[0].id);
        }
      })
      .catch((err) => {
        if (!active) return;
        setMatchesError(err.message || 'Unable to load matches');
      })
      .finally(() => {
        if (active) setMatchesLoading(false);
      });
    return () => {
      active = false;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Load chat history whenever the selected match changes
  useEffect(() => {
    let active = true;
    setChatMessages([]);
    api
      .getChatHistory(selectedMatchId)
      .then((res) => {
        if (!active) return;
        setChatMessages(Array.isArray(res?.messages) ? res.messages : []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [selectedMatchId]);

  const currentMatch = useMemo(
    () => matches.find((m) => m.id === selectedMatchId) || null,
    [matches, selectedMatchId]
  );

  const showNotice = useCallback((text, ms = 4500) => {
    setNotice(text);
    setTimeout(() => {
      setNotice((prev) => (prev === text ? null : prev));
    }, ms);
  }, []);

  const handleChatMessage = useCallback((msg) => {
    if (!msg) return;
    setChatMessages((prev) => {
      if (prev.some((m) => String(m.id) === String(msg.id))) return prev;
      return [...prev.slice(-99), msg];
    });
  }, []);

  const handleLeaderboardUpdate = useCallback(
    (info) => {
      setLeaderboardSignal((n) => n + 1);
      if (info && typeof info.over_num === 'number') {
        showNotice(
          `Over ${info.over_num + 1} complete: ${info.total_runs} runs (${info.actual_bucket}) — estimates scored.`,
          5000
        );
      }
    },
    [showNotice]
  );

  const handleInningsComplete = useCallback(
    (info) => {
      setLeaderboardSignal((n) => n + 1);
      if (info?.next_innings) {
        showNotice(
          `Innings ${info.completed_innings} complete. Innings ${info.next_innings} begins on the next delivery.`,
          6000
        );
      }
    },
    [showNotice]
  );

  const { balls, status, loading, error, lastUpdatedAt } = useMatchSocket(
    selectedMatchId,
    {
      onChatMessage: handleChatMessage,
      onLeaderboardUpdate: handleLeaderboardUpdate,
      onInningsComplete: handleInningsComplete,
    }
  );

  const summary = useMemo(
    () => computeLiveSummary(currentMatch, balls),
    [currentMatch, balls]
  );

  // Stale-data indicator: live match with offline/reconnecting status OR >12s since last update
  const isStale = useMemo(() => {
    if (!currentMatch || String(currentMatch.status).toLowerCase() !== 'live') {
      return false;
    }
    if (status === 'offline' || status === 'reconnecting') return true;
    if (lastUpdatedAt && nowMs - lastUpdatedAt > STALE_THRESHOLD_MS) return true;
    return false;
  }, [currentMatch, status, lastUpdatedAt, nowMs]);

  const handleAuthSuccess = ({ token: newToken, user: newUser }) => {
    setToken(newToken);
    setUser(newUser);
    localStorage.setItem(TOKEN_KEY, newToken);
    localStorage.setItem(USER_KEY, JSON.stringify(newUser));
  };

  const handleLogout = () => {
    setToken('');
    setUser(null);
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  };

  const handleSimulateBall = async () => {
    if (!token || simulating) return;
    setSimulating(true);
    try {
      await api.simulateBall(selectedMatchId, token);
    } catch (err) {
      showNotice(err.message || 'Unable to trigger next ball');
    } finally {
      setSimulating(false);
    }
  };

  const handleOpenMatchFromDirectory = (matchId) => {
    setSelectedMatchId(matchId);
    setActiveView('dashboard');
  };

  return (
    <div className="min-h-screen bg-navy-950 text-slate-50 flex flex-col">
      <Header
        activeView={activeView}
        onNavigate={setActiveView}
        status={status}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        user={user}
        onOpenAuth={() => setAuthOpen(true)}
        onLogout={handleLogout}
        onSimulateBall={handleSimulateBall}
        simulating={simulating}
      />

      <main className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-4 sm:px-6 sm:py-5">
        {notice && (
          <div
            role="status"
            aria-live="polite"
            className="mb-4 rounded-lg border border-teal-400/35 bg-teal-400/10 px-4 py-2.5 text-xs font-medium text-teal-200"
          >
            {notice}
          </div>
        )}

        {activeView === 'matches' && (
          <MatchesDirectory
            matches={matches}
            selectedMatchId={selectedMatchId}
            onOpenMatch={handleOpenMatchFromDirectory}
            loading={matchesLoading}
            error={matchesError}
          />
        )}

        {activeView === 'insights' && (
          <AIInsightsPage
            summary={summary}
            lastUpdatedAt={lastUpdatedAt}
            analystSlot={
              <MatchAnalyst
                matchId={selectedMatchId}
                match={currentMatch}
                summary={summary}
                expanded
              />
            }
          />
        )}

        {activeView === 'dashboard' && (
          <div className="space-y-4">
            {/* Compact match selector strip */}
            <MatchSelectorStrip
              matches={matches}
              selectedMatchId={selectedMatchId}
              onSelectMatch={setSelectedMatchId}
              loading={matchesLoading}
              error={matchesError}
            />

            {/* Main hero scorecard */}
            <Scoreboard
              match={currentMatch}
              summary={summary}
              status={status}
              lastUpdatedAt={lastUpdatedAt}
              isStale={isStale}
              loading={loading}
            />

            {/* Balanced two-column layout on desktop; natural priority stack on mobile */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
              {/* Primary focus: Match Centre */}
              <div className="order-2 lg:order-1 lg:col-span-8 min-w-0">
                <MatchCentre
                  match={currentMatch}
                  matchId={selectedMatchId}
                  balls={balls}
                  summary={summary}
                  loading={loading}
                  error={error}
                  chatMessages={chatMessages}
                  user={user}
                  token={token}
                  onOpenAuth={() => setAuthOpen(true)}
                />
              </div>

              {/* Intelligence Rail: AI Insights + Over Forecast + Integrated Match Analyst */}
              <aside
                className="order-1 lg:order-2 lg:col-span-4 space-y-4 min-w-0 lg:sticky lg:top-[76px]"
                aria-label="AI insights, predictions, and analyst tools"
              >
                <AIInsightsPanel
                  summary={summary}
                  lastUpdatedAt={lastUpdatedAt}
                />
                <OverForecastPanel
                  matchId={selectedMatchId}
                  summary={summary}
                  user={user}
                  token={token}
                  leaderboardSignal={leaderboardSignal}
                  onOpenAuth={() => setAuthOpen(true)}
                />
                <MatchAnalyst
                  matchId={selectedMatchId}
                  match={currentMatch}
                  summary={summary}
                />
              </aside>
            </div>
          </div>
        )}
      </main>

      <footer className="border-t border-navy-800 py-4 text-center text-[11px] text-slate-500">
        <div className="mx-auto max-w-[1360px] px-4 sm:px-6 flex flex-wrap items-center justify-between gap-2">
          <span>Krikbuzz Live · Sports Intelligence &amp; Analysis (not a betting platform)</span>
          <span>All predictions are statistical estimates, not guaranteed outcomes.</span>
        </div>
      </footer>

      <AuthModal
        isOpen={authOpen}
        onClose={() => setAuthOpen(false)}
        onAuthSuccess={handleAuthSuccess}
      />
    </div>
  );
}
