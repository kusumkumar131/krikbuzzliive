import { WebSocketServer, WebSocket } from 'ws';
import { pool } from '../db.js';
import { subscribeAllMatches } from '../redis.js';

/**
 * Map of matchId -> Set<ClientState>
 * ClientState = { ws, matchId, replaying, buffer, lastSentSeq, isAlive }
 */
const matchClients = new Map();

function addClient(client) {
  let set = matchClients.get(client.matchId);
  if (!set) {
    set = new Set();
    matchClients.set(client.matchId, set);
  }
  set.add(client);
}

function removeClient(client) {
  const set = matchClients.get(client.matchId);
  if (!set) return;
  set.delete(client);
  if (set.size === 0) {
    matchClients.delete(client.matchId);
  }
}

function safeSend(ws, payload) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function deliverEventToClient(client, payload) {
  if (client.ws.readyState !== WebSocket.OPEN) return;

  if (client.replaying) {
    client.buffer.push(payload);
    return;
  }

  if (payload.type === 'ball') {
    if (payload.seq <= client.lastSentSeq) {
      return; // Deduplicate strictly by monotonically increasing seq
    }
    client.lastSentSeq = payload.seq;
  }

  safeSend(client.ws, payload);
}

/**
 * Broadcasts a Redis pub/sub event to all local WebSocket clients subscribed to matchId.
 */
function broadcastFromRedis(matchId, payload) {
  const set = matchClients.get(matchId);
  if (!set || set.size === 0) return;

  for (const client of set) {
    deliverEventToClient(client, payload);
  }
}

/**
 * Initializes the native ws WebSocketServer at /ws?matchId=<id>&since=<seq>
 * and wires Redis pSubscribe('match:*') for multi-instance fan-out.
 */
export async function attachWebSocketServer(httpServer) {
  const wss = new WebSocketServer({ noServer: true });

  await subscribeAllMatches(broadcastFromRedis);

  httpServer.on('upgrade', (request, socket, head) => {
    try {
      const url = new URL(request.url, `http://${request.headers.host || 'localhost'}`);
      if (url.pathname !== '/ws') {
        socket.destroy();
        return;
      }

      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request, url);
      });
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', async (ws, _request, url) => {
    const matchId = (url.searchParams.get('matchId') || 'demo').trim();
    const rawSince = url.searchParams.get('since');
    const parsedSince = rawSince !== null && rawSince !== '' ? Number(rawSince) : 0;
    const since =
      Number.isInteger(parsedSince) && parsedSince >= 0 ? parsedSince : 0;

    // 1. Register client immediately with replaying=true so live Redis events buffer during DB replay
    const client = {
      ws,
      matchId,
      replaying: true,
      buffer: [],
      lastSentSeq: since,
      isAlive: true,
    };
    addClient(client);

    ws.on('pong', () => {
      client.isAlive = true;
    });

    ws.on('close', () => {
      removeClient(client);
    });

    ws.on('error', (err) => {
      console.error(`[ws] Client error (match=${matchId}):`, err.message);
      removeClient(client);
    });

    // 2. Replay all missed balls from Postgres (seq > since ORDER BY seq ASC)
    let lastReplayedSeq = since;
    try {
      const result = await pool.query(
        `SELECT id, match_id, seq, innings, over_num, ball_in_over,
                batter, bowler, runs_off_bat, extras, extra_type,
                is_wicket, wicket_type, commentary, created_at
         FROM balls
         WHERE match_id = $1 AND seq > $2
         ORDER BY seq ASC`,
        [matchId, since]
      );

      for (const row of result.rows) {
        if (ws.readyState !== WebSocket.OPEN) break;
        safeSend(ws, { type: 'ball', ...row });
        lastReplayedSeq = row.seq;
      }
    } catch (err) {
      console.error(`[ws] Replay failed (match=${matchId}, since=${since}):`, err.message);
      safeSend(ws, { type: 'error', error: 'Failed to replay missed balls' });
    } finally {
      // 3. Flush buffered live Redis events strictly ensuring seq > lastReplayedSeq
      client.lastSentSeq = lastReplayedSeq;
      const buffered = client.buffer;
      client.buffer = [];
      client.replaying = false;

      if (ws.readyState === WebSocket.OPEN) {
        for (const payload of buffered) {
          if (payload.type === 'ball') {
            if (payload.seq > client.lastSentSeq) {
              client.lastSentSeq = payload.seq;
              safeSend(ws, payload);
            }
          } else {
            safeSend(ws, payload);
          }
        }

        safeSend(ws, {
          type: 'sync',
          matchId,
          lastReplayedSeq: client.lastSentSeq,
        });
      }
    }
  });

  // Periodic heartbeat to terminate stale connections cleanly
  const heartbeat = setInterval(() => {
    for (const set of matchClients.values()) {
      for (const client of set) {
        if (!client.isAlive) {
          client.ws.terminate();
          removeClient(client);
          continue;
        }
        client.isAlive = false;
        if (client.ws.readyState === WebSocket.OPEN) {
          client.ws.ping();
        }
      }
    }
  }, 30000);

  wss.on('close', () => {
    clearInterval(heartbeat);
  });

  console.log('[ws] WebSocket server attached at /ws');
  return wss;
}
