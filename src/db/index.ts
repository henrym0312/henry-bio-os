import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';

interface CloudflareContextLike {
  env?: {
    HYPERDRIVE?: {
      connectionString?: string;
    };
  };
}

declare global {
  var __henryBioOsPool: Pool | undefined;
  var __henryBioOsDb: NodePgDatabase<typeof schema> | undefined;
}

const isWorkersRuntime =
  typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers';

const CLOUDFLARE_CONTEXT_SYMBOL = Symbol.for('__cloudflare-context__');

// Share a single Pool per Cloudflare request context so multi-query routes (e.g. ingest + sync_logs)
// reuse one pool without leaking I/O across separate Worker requests.
const workerRequestDbs = new WeakMap<object, NodePgDatabase<typeof schema>>();

function getCloudflareContextObj(): CloudflareContextLike | undefined {
  return (globalThis as Record<symbol, CloudflareContextLike | undefined>)[
    CLOUDFLARE_CONTEXT_SYMBOL
  ];
}

function createDb(cfCtx?: CloudflareContextLike): NodePgDatabase<typeof schema> {
  const hyperdriveUrl = cfCtx?.env?.HYPERDRIVE?.connectionString;
  const connectionString = hyperdriveUrl || process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL environment variable is not defined');
  }

  const usingHyperdrive = Boolean(hyperdriveUrl);
  const isLocal =
    connectionString.includes('localhost') || connectionString.includes('127.0.0.1');

  const pool =
    !isWorkersRuntime && globalThis.__henryBioOsPool
      ? globalThis.__henryBioOsPool
      : new Pool({
          connectionString,
          max: isWorkersRuntime ? (usingHyperdrive ? 3 : 1) : 10,
          idleTimeoutMillis: isWorkersRuntime ? 100 : 10000,
          connectionTimeoutMillis: 5000,
          ...(isLocal || usingHyperdrive ? {} : { ssl: { rejectUnauthorized: false } }),
        });

  if (!isWorkersRuntime) {
    globalThis.__henryBioOsPool = pool;
  }

  return drizzle(pool, { schema });
}

export function getDb(): NodePgDatabase<typeof schema> {
  if (isWorkersRuntime) {
    const cfCtx = getCloudflareContextObj();
    if (cfCtx && typeof cfCtx === 'object') {
      const existing = workerRequestDbs.get(cfCtx);
      if (existing) return existing;
      const db = createDb(cfCtx);
      workerRequestDbs.set(cfCtx, db);
      return db;
    }
    return createDb();
  }
  if (!globalThis.__henryBioOsDb) {
    globalThis.__henryBioOsDb = createDb(getCloudflareContextObj());
  }
  return globalThis.__henryBioOsDb;
}

export { schema };
