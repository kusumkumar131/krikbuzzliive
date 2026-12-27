import { createClient } from 'redis';
import { config } from './config.js';

export const redisPub = createClient({ url: config.redisUrl });
export const redisSub = redisPub.duplicate();

redisPub.on('error', (err) => {
  console.error('[redis:pub] Error:', err.message);
});

redisSub.on('error', (err) => {
  console.error('[redis:sub] Error:', err.message);
});

let connected = false;

export async function connectRedis() {
  if (connected) return;
  await Promise.all([redisPub.connect(), redisSub.connect()]);
  connected = true;
  console.log('[redis] Connected pub & sub clients');
}

export async function disconnectRedis() {
  if (!connected) return;
  await Promise.allSettled([redisPub.quit(), redisSub.quit()]);
  connected = false;
}

export function matchChannel(matchId) {
  return `match:${matchId}`;
}

/**
 * Publish an event immediately to Redis pub/sub for cross-instance fan-out.
 */
export async function publishMatchEvent(matchId, payload) {
  if (!redisPub.isOpen) {
    throw new Error('Redis publisher client is not connected');
  }
  await redisPub.publish(matchChannel(matchId), JSON.stringify(payload));
}

/**
 * Subscribe to all match:* channels using Redis pSubscribe.
 * Handler receives (matchId, parsedPayload).
 */
export async function subscribeAllMatches(handler) {
  await redisSub.pSubscribe('match:*', (message, channel) => {
    const matchId = channel.slice('match:'.length);
    try {
      const payload = JSON.parse(message);
      handler(matchId, payload);
    } catch (err) {
      console.error('[redis:sub] Failed to parse message on', channel, err);
    }
  });
  console.log('[redis:sub] Subscribed to pattern match:*');
}

// In-memory fallback only if Redis temporarily throws during rate-limit check
const fallbackBuckets = new Map();

/**
 * Sliding-window rate limiter: max `limit` events per `windowMs` per key.
 * Uses Redis sorted sets for accurate multi-instance enforcement.
 * Returns { allowed: boolean, remaining: number, retryAfterSec: number }.
 */
export async function checkChatRateLimit(userId, limit = 5, windowMs = 10000) {
  const now = Date.now();
  const windowStart = now - windowMs;
  const key = `ratelimit:chat:${userId}`;

  if (redisPub.isOpen) {
    try {
      await redisPub.zRemRangeByScore(key, '-inf', windowStart);
      const count = await redisPub.zCard(key);

      if (count >= limit) {
        const oldest = await redisPub.zRangeWithScores(key, 0, 0);
        const oldestScore = oldest.length > 0 ? oldest[0].score : now;
        const retryAfterMs = Math.max(1000, windowMs - (now - oldestScore));
        return {
          allowed: false,
          remaining: 0,
          retryAfterSec: Math.ceil(retryAfterMs / 1000),
        };
      }

      const member = `${now}-${Math.random().toString(36).slice(2, 10)}`;
      await redisPub.zAdd(key, [{ score: now, value: member }]);
      await redisPub.pExpire(key, windowMs + 2000);
      return {
        allowed: true,
        remaining: Math.max(0, limit - count - 1),
        retryAfterSec: 0,
      };
    } catch (err) {
      console.warn('[ratelimit] Redis failed, using local fallback:', err.message);
    }
  }

  const timestamps = (fallbackBuckets.get(key) || []).filter((t) => t > windowStart);
  if (timestamps.length >= limit) {
    const retryAfterMs = Math.max(1000, windowMs - (now - timestamps[0]));
    fallbackBuckets.set(key, timestamps);
    return {
      allowed: false,
      remaining: 0,
      retryAfterSec: Math.ceil(retryAfterMs / 1000),
    };
  }
  timestamps.push(now);
  fallbackBuckets.set(key, timestamps);
  return {
    allowed: true,
    remaining: Math.max(0, limit - timestamps.length),
    retryAfterSec: 0,
  };
}
