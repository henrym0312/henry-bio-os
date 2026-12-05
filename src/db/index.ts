import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';

declare global {
  var __henryBioOsPool: Pool | undefined;
  var __henryBioOsDb: NodePgDatabase<typeof schema> | undefined;
}

const isWorkersRuntime =
  typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers';

const CLOUDFLARE_CONTEXT_SYMBOL = Symbol.for('__cloudflare-context__');

function resolveConnectionString(): string {
  const cfCtx = (
    globalThis as Record<symbol, { env?: { HYPERDRIVE?: { connectionString?: string } } }>
  )[CLOUDFLARE_CONTEXT_SYMBOL];
  const hyperdriveUrl = cfCtx?.env?.HYPERDRIVE?.connectionString;
  if (hyperdriveUrl) return hyperdriveUrl;

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL environment variable is not defined');
  }
  return connectionString;
}

function createDb(): NodePgDatabase<typeof schema> {
  const connectionString = resolveConnectionString();
  const usingHyperdrive = Boolean(
    (globalThis as Record<symbol, { env?: { HYPERDRIVE?: { connectionString?: string } } }>)[
      CLOUDFLARE_CONTEXT_SYMBOL
    ]?.env?.HYPERDRIVE?.connectionString,
  );

  const isLocal =
    connectionString.includes('localhost') || connectionString.includes('127.0.0.1');

  const pool =
    !isWorkersRuntime && globalThis.__henryBioOsPool
      ? globalThis.__henryBioOsPool
      : new Pool({
          connectionString,
          max: isWorkersRuntime ? 3 : 10,
          idleTimeoutMillis: isWorkersRuntime ? 100 : 10000,
          connectionTimeoutMillis: 5000,
          ...(isLocal || usingHyperdrive ? {} : { ssl: { rejectUnauthorized: false } }),
        });

  if (!isWorkersRuntime && process.env.NODE_ENV !== 'production') {
    globalThis.__henryBioOsPool = pool;
  }

  return drizzle(pool, { schema });
}

export function getDb(): NodePgDatabase<typeof schema> {
  if (isWorkersRuntime) {
    return createDb();
  }
  if (!globalThis.__henryBioOsDb) {
    globalThis.__henryBioOsDb = createDb();
  }
  return globalThis.__henryBioOsDb;
}

export { schema };
