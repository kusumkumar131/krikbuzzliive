import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcrypt';
import { pool } from '../src/db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function runSchema() {
  const schemaPath = path.join(__dirname, 'schema.sql');
  const sql = await fs.readFile(schemaPath, 'utf8');
  await pool.query(sql);
}

async function seed() {
  console.log('[seed] Applying schema...');
  await runSchema();

  const adminEmail = 'admin@krikbuzz.live';
  const adminPasswordHash = await bcrypt.hash('Admin@123', 10);

  const fanEmail = 'fan@krikbuzz.live';
  const fanPasswordHash = await bcrypt.hash('Fan@123', 10);

  console.log('[seed] Upserting admin and demo fan users...');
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

  console.log('[seed] Upserting always-live demo match...');
  await pool.query(
    `INSERT INTO matches (id, title, team_a, team_b, status, current_innings, last_seq)
     VALUES ($1, $2, $3, $4, 'live', 1, 0)
     ON CONFLICT (id) DO NOTHING`,
    ['demo', 'India vs Australia · T20 Live Thriller', 'India', 'Australia']
  );

  console.log('[seed] Done.');
  console.log('  Admin login: admin@krikbuzz.live / Admin@123');
  console.log('  Fan login:   fan@krikbuzz.live / Fan@123');
  console.log('  Match ID:    demo');
}

seed()
  .catch((err) => {
    console.error('[seed] Failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
