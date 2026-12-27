import 'dotenv/config';

export const config = {
  port: Number.parseInt(process.env.PORT || '4000', 10),
  corsOrigin: process.env.CORS_ORIGIN || '*',
  databaseUrl:
    process.env.DATABASE_URL ||
    'postgres://krikbuzz:krikbuzz_dev@localhost:5432/krikbuzz',
  redisUrl: process.env.REDIS_URL || 'redis://localhost:6379',
  jwtSecret:
    process.env.JWT_SECRET || 'krikbuzz-live-dev-secret-change-in-production',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  geminiApiKey: process.env.GEMINI_API_KEY?.trim() || '',
  geminiModel: process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash',
  simulatorEnabled: process.env.SIMULATOR_ENABLED !== 'false',
  simulatorMatchId: process.env.SIMULATOR_MATCH_ID || 'demo',
  simulatorIntervalMs: Math.max(
    500,
    Number.parseInt(process.env.SIMULATOR_INTERVAL_MS || '3000', 10)
  ),
};
