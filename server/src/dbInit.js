import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcrypt';
import { pool } from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA_PATH = path.resolve(__dirname, '../db/schema.sql');

export async function applySchema() {
  const sql = await fs.readFile(SCHEMA_PATH, 'utf8');
  await pool.query(sql);
}

export async function ensureSeedData({ updatePasswords = false } = {}) {
  const adminEmail = 'admin@krikbuzz.live';
  const fanEmail = 'fan@krikbuzz.live';
  const adminPasswordHash = await bcrypt.hash('Admin@123', 10);
  const fanPasswordHash = await bcrypt.hash('Fan@123', 10);

  if (updatePasswords) {
    await pool.query(
      `INSERT INTO users (email, password_hash, name, role)
       VALUES ($1, $2, $3, 'admin')
       ON CONFLICT (email) DO UPDATE
         SET password_hash = EXCLUDED.password_hash,
             name = EXCLUDED.name,
             role = 'admin'`,
      [adminEmail, adminPasswordHash, 'Match Admin']
    );

    await pool.query(
      `INSERT INTO users (email, password_hash, name, role)
       VALUES ($1, $2, $3, 'fan')
       ON CONFLICT (email) DO UPDATE
         SET password_hash = EXCLUDED.password_hash,
             name = EXCLUDED.name,
             role = 'fan'`,
      [fanEmail, fanPasswordHash, 'Demo Fan']
    );
  } else {
    await pool.query(
      `INSERT INTO users (email, password_hash, name, role)
       VALUES ($1, $2, $3, 'admin')
       ON CONFLICT (email) DO NOTHING`,
      [adminEmail, adminPasswordHash, 'Match Admin']
    );

    await pool.query(
      `INSERT INTO users (email, password_hash, name, role)
       VALUES ($1, $2, $3, 'fan')
       ON CONFLICT (email) DO NOTHING`,
      [fanEmail, fanPasswordHash, 'Demo Fan']
    );
  }

  await pool.query(
    `INSERT INTO matches (id, title, team_a, team_b, status, current_innings, last_seq)
     VALUES ($1, $2, $3, $4, 'live', 1, 0)
     ON CONFLICT (id) DO NOTHING`,
    ['demo', 'India vs Australia · T20 Live Thriller', 'India', 'Australia']
  );
}

/**
 * Ensures schema tables and demo records exist safely on boot
 * (helpful on managed hosts like Render free tier without shell access).
 */
export async function initDatabase() {
  await applySchema();
  await ensureSeedData({ updatePasswords: false });
}
