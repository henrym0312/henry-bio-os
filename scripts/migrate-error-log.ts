import path from 'node:path';
import dotenv from 'dotenv';
import { sql } from 'drizzle-orm';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

import { getDb } from '../src/db';

async function main() {
  const db = getDb();
  console.log('Creating system_error_log table (if not exists)...');

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS system_error_log (
      id SERIAL PRIMARY KEY,
      fingerprint TEXT NOT NULL UNIQUE,
      platform TEXT NOT NULL,
      source TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'error',
      message TEXT NOT NULL,
      stack_trace TEXT,
      context_json JSONB,
      status TEXT NOT NULL DEFAULT 'open',
      occurrence_count INTEGER NOT NULL DEFAULT 1,
      first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_notified_at TIMESTAMPTZ,
      resolved_at TIMESTAMPTZ
    );
  `);

  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS idx_system_error_log_status_last_seen
    ON system_error_log (status, last_seen_at DESC);
  `);

  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS idx_system_error_log_platform_source
    ON system_error_log (platform, source);
  `);

  console.log('Migration system_error_log complete.');
  process.exit(0);
}

main().catch((err) => {
  console.error('Migration failed:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
