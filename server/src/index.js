import http from 'node:http';
import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import { pool } from './db.js';
import { initDatabase } from './dbInit.js';
import { connectRedis, disconnectRedis } from './redis.js';
import authRoutes from './routes/auth.js';
import matchRoutes from './routes/matches.js';
import { attachWebSocketServer } from './ws/socketServer.js';
import { startSimulator, stopSimulator } from './services/simulator.js';

const app = express();

app.use(
  cors({
    origin: config.corsOrigin === '*' ? true : config.corsOrigin.split(',').map((s) => s.trim()),
    credentials: true,
  })
);
app.use(express.json({ limit: '256kb' }));

// Root info endpoint (useful for platform probes)
app.get('/', (_req, res) => {
  res.json({
    service: 'Krikbuzz Live API',
    status: 'ok',
    health: '/api/health',
  });
});

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/matches', matchRoutes);

// 404 handler for unknown API routes
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API route not found' });
});

// Global error handler
app.use((err, _req, res, _next) => {
  console.error('[server] Unhandled error:', err);
  res.status(err.status || 500).json({
    error: err.message || 'Internal server error',
  });
});

const server = http.createServer(app);

async function bootstrap() {
  await pool.query('SELECT 1');
  console.log('[db] Connected to PostgreSQL');

  // Auto-apply schema & idempotent demo seed if DB is fresh
  await initDatabase();
  console.log('[db] Schema & seed data verified');

  await connectRedis();
  const wss = await attachWebSocketServer(server);

  server.listen(config.port, '0.0.0.0', () => {
    console.log(`[server] Krikbuzz Live listening on http://0.0.0.0:${config.port}`);
    startSimulator();
  });

  const shutdown = async (signal) => {
    console.log(`[server] Received ${signal}, shutting down gracefully...`);
    stopSimulator();
    wss.close();
    server.close(async () => {
      await Promise.allSettled([disconnectRedis(), pool.end()]);
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 5000).unref();
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  console.error('[server] Fatal startup error:', err);
  process.exit(1);
});
