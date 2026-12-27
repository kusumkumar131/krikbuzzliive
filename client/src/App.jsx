import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Activity, Target, MessageSquare, Sparkles } from 'lucide-react';
import { api } from './api';
import { useMatchSocket } from './hooks/useMatchSocket';
import { computeLiveSummary } from './utils/cricket';
import { Scoreboard } from './components/Scoreboard';
import { AuthModal } from './components/AuthModal';
import { FeedTab } from './components/FeedTab';
import { PredictTab } from './components/PredictTab';
import { ChatTab } from './components/ChatTab';
import { AskTab } from './components/AskTab';

const DEFAULT_MATCH_ID = 'demo';
const TOKEN_KEY = 'krikbuzz_token';
const USER_KEY = 'krikbuzz_user';

const TABS = [
  { id: 'feed', label: 'Feed', icon: Activity },
  { id: 'predict', label: 'Predict', icon: Target },
  { id: 'chat', label: 'Chat', icon: MessageSquare },
  { id: 'ask', label: 'Ask AI', icon: Sparkles },
];

function loadStoredUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export default function App() {
  const [matchId] = useState(DEFAULT_MATCH_ID);
  const [match, setMatch] = useState(null);
  const [activeTab, setActiveTab] = useState('feed');
  const [authOpen, setAuthOpen] = useState(false);
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY) || '');
  const [user, setUser] = useState(loadStoredUser);
  const [chatMessages, setChatMessages] = useState([]);
  const [leaderboardSignal, setLeaderboardSignal] = useState(0);
  const [simulating, setSimulating] = useState(false);
  const [banner, setBanner] = useState(null);
  const tabRefs = useRef([]);

  // Load match metadata & initial chat history
  useEffect(() => {
    let active = true;
    api
      .getMatches()
      .then((res) => {
        if (!active) return;
        const found = (res?.matches || []).find((m) => m.id === matchId);
        if (found) setMatch(found);
      })
      .catch(() => {});

    api
      .getChatHistory(matchId)
      .then((res) => {
        if (!active) return;
        setChatMessages(Array.isArray(res?.messages) ? res.messages : []);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [matchId]);

  const handleChatMessage = useCallback((msg) => {
    if (!msg) return;
    setChatMessages((prev) => {
      if (prev.some((m) => String(m.id) === String(msg.id))) return prev;
      return [...prev.slice(-99), msg];
    });
  }, []);

  const handleLeaderboardUpdate = useCallback((info) => {
    setLeaderboardSignal((n) => n + 1);
    if (info && typeof info.over_num === 'number') {
      setBanner(
        `Over ${info.over_num + 1} complete: ${info.total_runs} runs (${info.actual_bucket}) — predictions scored!`
      );
      setTimeout(() => setBanner(null), 5000);
    }
  }, []);

  const handleInningsComplete = useCallback((info) => {
    setLeaderboardSignal((n) => n + 1);
    if (info?.next_innings) {
      setBanner(
        `Innings ${info.completed_innings} complete! Starting Innings ${info.next_innings} on the next delivery.`
      );
      setTimeout(() => setBanner(null), 6000);
    }
  }, []);

  const { balls, status, loading, error } = useMatchSocket(matchId, {
    onChatMessage: handleChatMessage,
    onLeaderboardUpdate: handleLeaderboardUpdate,
    onInningsComplete: handleInningsComplete,
  });

  const summary = useMemo(() => computeLiveSummary(match, balls), [match, balls]);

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
      await api.simulateBall(matchId, token);
    } catch (err) {
      setBanner(err.message || 'Unable to trigger next ball');
      setTimeout(() => setBanner(null), 4000);
    } finally {
      setSimulating(false);
    }
  };

  // Accessible keyboard arrow navigation for tabs
  const handleTabKeyDown = (e, index) => {
    let nextIndex = null;
    if (e.key === 'ArrowRight') nextIndex = (index + 1) % TABS.length;
    else if (e.key === 'ArrowLeft') nextIndex = (index - 1 + TABS.length) % TABS.length;
    else if (e.key === 'Home') nextIndex = 0;
    else if (e.key === 'End') nextIndex = TABS.length - 1;

    if (nextIndex !== null) {
      e.preventDefault();
      setActiveTab(TABS[nextIndex].id);
      tabRefs.current[nextIndex]?.focus();
    }
  };

  return (
    <div className="min-h-screen bg-pitch-950 text-slate-100 flex flex-col">
      <Scoreboard
        match={match}
        summary={summary}
        status={status}
        user={user}
        onOpenAuth={() => setAuthOpen(true)}
        onLogout={handleLogout}
        onSimulateBall={handleSimulateBall}
        simulating={simulating}
      />

      {/* Desktop/Tablet top tab bar */}
      <nav
        className="hidden sm:block border-b border-pitch-800 bg-pitch-950/90"
        aria-label="Match centre sections"
      >
        <div
          className="mx-auto flex max-w-3xl gap-1 px-4"
          role="tablist"
          aria-orientation="horizontal"
        >
          {TABS.map((tab, idx) => {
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
                id={`tab-${tab.id}`}
                aria-selected={active}
                aria-controls={`panel-${tab.id}`}
                tabIndex={active ? 0 : -1}
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className={`inline-flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-semibold transition ${
                  active
                    ? 'border-turf-400 text-turf-400'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pt-4 pb-24 sm:pb-10">
        {banner && (
          <div
            role="status"
            aria-live="polite"
            className="mb-3 rounded-xl border border-turf-500/40 bg-turf-500/15 px-3.5 py-2 text-xs font-medium text-emerald-200"
          >
            {banner}
          </div>
        )}

        <div
          role="tabpanel"
          id={`panel-${activeTab}`}
          aria-labelledby={`tab-${activeTab}`}
        >
          {activeTab === 'feed' && (
            <FeedTab balls={balls} loading={loading} error={error} />
          )}
          {activeTab === 'predict' && (
            <PredictTab
              matchId={matchId}
              summary={summary}
              user={user}
              token={token}
              leaderboardSignal={leaderboardSignal}
              onOpenAuth={() => setAuthOpen(true)}
            />
          )}
          {activeTab === 'chat' && (
            <ChatTab
              matchId={matchId}
              messages={chatMessages}
              user={user}
              token={token}
              onOpenAuth={() => setAuthOpen(true)}
            />
          )}
          {activeTab === 'ask' && <AskTab matchId={matchId} />}
        </div>
      </main>

      {/* Mobile bottom tab bar */}
      <nav
        className="fixed inset-x-0 bottom-0 z-30 border-t border-pitch-700/80 bg-pitch-900/95 backdrop-blur-md sm:hidden"
        aria-label="Mobile match centre navigation"
      >
        <div
          className="grid grid-cols-4 pb-[env(safe-area-inset-bottom)]"
          role="tablist"
          aria-orientation="horizontal"
        >
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls={`panel-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
                className={`flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-semibold transition ${
                  active ? 'text-turf-400' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </nav>

      <AuthModal
        isOpen={authOpen}
        onClose={() => setAuthOpen(false)}
        onAuthSuccess={handleAuthSuccess}
      />
    </div>
  );
}
