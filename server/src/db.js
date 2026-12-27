import pg from 'pg';
import { config } from './config.js';

const { Pool } = pg;

function shouldUseSsl(connectionString) {
  if (process.env.DATABASE_SSL === 'true') return true;
  if (process.env.DATABASE_SSL === 'false') return false;
  if (!connectionString) return false;
  return (
    connectionString.includes('sslmode=require') ||
    connectionString.includes('.render.com') ||
    connectionString.includes('.neon.tech') ||
    connectionString.includes('.supabase.co')
  );
}

const useSsl = shouldUseSsl(config.databaseUrl);

export const pool = new Pool({
  connectionString: config.databaseUrl,
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 8000,
  ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
});

pool.on('error', (err) => {
  console.error('[db] Unexpected pool error:', err.message);
});

export async function query(text, params) {
  return pool.query(text, params);
}

export async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
