import 'dotenv/config';
import { pool } from '../src/db.js';
import { applySchema, ensureSeedData } from '../src/dbInit.js';

async function seed() {
  console.log('[seed] Applying schema...');
  await applySchema();

  console.log('[seed] Upserting admin, demo fan, and live demo match...');
  await ensureSeedData({ updatePasswords: true });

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
