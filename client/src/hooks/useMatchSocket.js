import { useEffect, useRef, useState, useCallback } from 'react';
import { api } from '../api';

function buildWsUrl(matchId, since) {
  const explicit = (import.meta.env.VITE_WS_URL || '').replace(/\/$/, '');
  if (explicit) {
    return `${explicit}/ws?matchId=${encodeURIComponent(matchId)}&since=${since}`;
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws?matchId=${encodeURIComponent(matchId)}&since=${since}`;
}

/**
 * Resilient WebSocket hook for Krikbuzz Live.
 * - Reconnects automatically with exponential backoff using since=<lastSeqRef.current>
 * - Deduplicates incoming balls strictly by monotonically increasing `seq`
 * - Merges async AI commentary updates into existing ball cards by `seq`
 * - Tracks exact lastUpdatedAt timestamp for stale-data detection
 */
export function useMatchSocket(
  matchId,
  { onChatMessage, onLeaderboardUpdate, onInningsComplete } = {}
) {
  const [balls, setBalls] = useState([]);
  const [status, setStatus] = useState('reconnecting'); // 'live' | 'reconnecting' | 'offline'
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState(null);

  const lastSeqRef = useRef(0);
  const seenSeqsRef = useRef(new Set());
  const callbacksRef = useRef({
    onChatMessage,
    onLeaderboardUpdate,
    onInningsComplete,
  });

  useEffect(() => {
    callbacksRef.current = {
      onChatMessage,
      onLeaderboardUpdate,
      onInningsComplete,
    };
  }, [onChatMessage, onLeaderboardUpdate, onInningsComplete]);

  const mergeBall = useCallback((incoming) => {
    if (!incoming || typeof incoming.seq !== 'number') return;
    if (seenSeqsRef.current.has(incoming.seq)) return;

    seenSeqsRef.current.add(incoming.seq);
    if (incoming.seq > lastSeqRef.current) {
      lastSeqRef.current = incoming.seq;
    }

    setLastUpdatedAt(incoming.created_at ? new Date(incoming.created_at).getTime() : Date.now());

    setBalls((prev) => {
      if (prev.some((b) => b.seq === incoming.seq)) return prev;
      const next = [...prev, incoming];
      if (next.length > 1 && next[next.length - 2].seq > incoming.seq) {
        next.sort((a, b) => a.seq - b.seq);
      }
      return next;
    });
  }, []);

  const applyCommentary = useCallback((seq, commentary) => {
    if (typeof seq !== 'number' || !commentary) return;
    setLastUpdatedAt(Date.now());
    setBalls((prev) => {
      const idx = prev.findIndex((b) => b.seq === seq);
      if (idx === -1) return prev;
      if (prev[idx].commentary === commentary) return prev;
      const copy = prev.slice();
      copy[idx] = { ...copy[idx], commentary };
      return copy;
    });
  }, []);

  useEffect(() => {
    if (!matchId) return undefined;

    let unmounted = false;
    let ws = null;
    let reconnectTimer = null;
    let attempt = 0;

    // Reset state when switching matches
    lastSeqRef.current = 0;
    seenSeqsRef.current = new Set();
    setBalls([]);
    setLoading(true);
    setError(null);
    setStatus('reconnecting');
    setLastUpdatedAt(null);

    const scheduleReconnect = () => {
      if (unmounted) return;
      attempt += 1;
      const delayMs = Math.min(8000, 1000 * Math.pow(1.6, Math.min(attempt, 5)));
      setStatus(attempt >= 4 ? 'offline' : 'reconnecting');
      reconnectTimer = setTimeout(connect, delayMs);
    };

    const connect = () => {
      if (unmounted) return;
      const since = lastSeqRef.current;
      const url = buildWsUrl(matchId, since);

      try {
        ws = new WebSocket(url);
      } catch (err) {
        setError(err.message || 'Unable to open live connection');
        scheduleReconnect();
        return;
      }

      ws.onopen = () => {
        if (unmounted) {
          ws.close();
          return;
        }
        attempt = 0;
        setStatus('live');
        setError(null);
      };

      ws.onmessage = (event) => {
        if (unmounted) return;
        let payload;
        try {
          payload = JSON.parse(event.data);
        } catch {
          return;
        }

        if (payload.type === 'ball') {
          mergeBall(payload);
          setLoading(false);
        } else if (payload.type === 'commentary') {
          applyCommentary(payload.seq, payload.commentary);
        } else if (payload.type === 'sync') {
          setLoading(false);
          setStatus('live');
          if (
            typeof payload.lastReplayedSeq === 'number' &&
            payload.lastReplayedSeq > lastSeqRef.current
          ) {
            lastSeqRef.current = payload.lastReplayedSeq;
          }
          setLastUpdatedAt((prev) => prev || Date.now());
        } else if (payload.type === 'chat') {
          callbacksRef.current.onChatMessage?.(payload.message);
        } else if (payload.type === 'leaderboard') {
          callbacksRef.current.onLeaderboardUpdate?.(payload);
        } else if (payload.type === 'innings_complete') {
          callbacksRef.current.onInningsComplete?.(payload);
        } else if (payload.type === 'error') {
          setError(payload.error || 'Stream error');
        }
      };

      ws.onerror = () => {
        if (unmounted) return;
        setError('Live stream connection interrupted');
      };

      ws.onclose = () => {
        if (unmounted) return;
        scheduleReconnect();
      };
    };

    api
      .getBalls(matchId, 0)
      .then((res) => {
        if (unmounted) return;
        const initial = Array.isArray(res?.balls) ? res.balls : [];
        for (const b of initial) {
          mergeBall(b);
        }
        setLoading(false);
        if (initial.length > 0) {
          const latest = initial[initial.length - 1];
          setLastUpdatedAt(
            latest.created_at ? new Date(latest.created_at).getTime() : Date.now()
          );
        }
      })
      .catch((err) => {
        if (unmounted) return;
        setError(err.message || 'Could not load initial match data');
      })
      .finally(() => {
        if (!unmounted) connect();
      });

    return () => {
      unmounted = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (
        ws &&
        (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)
      ) {
        ws.close();
      }
    };
  }, [matchId, mergeBall, applyCommentary]);

  return {
    balls,
    status,
    loading,
    error,
    lastUpdatedAt,
    lastSeqRef,
  };
}
