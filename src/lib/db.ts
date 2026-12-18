import { Pool, type PoolClient, type QueryResultRow } from 'pg';
import type { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import path from 'node:path';
import { env } from './env';
import { logger } from './logger';
import { runMigrations } from './migrations';

export interface QueryResult<T extends QueryResultRow = QueryResultRow> {
  rows: T[];
  rowCount: number;
}

export interface DbClient {
  query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    params?: unknown[]
  ): Promise<QueryResult<T>>;
  exec(sql: string): Promise<void>;
}

const globalForDb = globalThis as unknown as {
  __pgPool?: Pool;
  __pglite?: PGlite;
  __dbInitPromise?: Promise<void>;
  __dbEngine?: 'postgres' | 'pglite';
};

function wrapPgClient(client: PoolClient | Pool): DbClient {
  return {
    async query<T extends QueryResultRow = QueryResultRow>(text: string, params?: unknown[]) {
      const res = await client.query<T>(text, params);
      return { rows: res.rows, rowCount: res.rowCount ?? res.rows.length };
    },
    async exec(sql: string) {
      await client.query(sql);
    },
  };
}

function wrapPglite(db: PGlite): DbClient {
  return {
    async query<T extends QueryResultRow = QueryResultRow>(text: string, params?: unknown[]) {
      const res = await db.query<T>(text, params);
      return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
    },
    async exec(sql: string) {
      await db.exec(sql);
    },
  };
}

async function initDatabase(): Promise<void> {
  if (globalForDb.__pglite || globalForDb.__pgPool) return;

  if (!env.useEmbeddedPg && env.databaseUrl) {
    const pool = new Pool({
      connectionString: env.databaseUrl,
      max: env.dbPoolMax,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
      ssl: env.databaseUrl.includes('sslmode=disable')
        ? false
        : env.isProd
          ? { rejectUnauthorized: env.dbSslRejectUnauthorized }
          : undefined,
    });
    pool.on('error', (err) => {
      logger.error('db.pool_error', 'Unexpected PostgreSQL pool error', { error: err.message });
    });
    globalForDb.__pgPool = pool;
    globalForDb.__dbEngine = 'postgres';
    await runMigrations(wrapPgClient(pool));
    logger.info('db.init', 'PostgreSQL pool initialized and migrations verified');
    return;
  }

  // Embedded PostgreSQL (PGlite) for local dev/testing without external daemon
  const { PGlite: PGliteClass } = await import('@electric-sql/pglite');
  const dataDir = env.isTest ? undefined : path.resolve(process.cwd(), env.embeddedPgDir);
  if (dataDir) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  const pgLite = dataDir ? new PGliteClass(dataDir) : new PGliteClass();
  await pgLite.waitReady;
  globalForDb.__pglite = pgLite;
  globalForDb.__dbEngine = 'pglite';
  await runMigrations(wrapPglite(pgLite));
  logger.info('db.init', 'Embedded PostgreSQL (PGlite) initialized and migrations verified', {
    inMemory: !dataDir,
  });
}

export async function ensureDbReady(): Promise<void> {
  if (!globalForDb.__dbInitPromise) {
    globalForDb.__dbInitPromise = initDatabase().catch((err) => {
      globalForDb.__dbInitPromise = undefined;
      throw err;
    });
  }
  await globalForDb.__dbInitPromise;
}

export async function setTestDatabase(instance: PGlite): Promise<void> {
  globalForDb.__pglite = instance;
  globalForDb.__pgPool = undefined;
  globalForDb.__dbEngine = 'pglite';
  globalForDb.__dbInitPromise = runMigrations(wrapPglite(instance)).then(() => undefined);
  await globalForDb.__dbInitPromise;
}

export async function resetDbForTests(): Promise<void> {
  if (globalForDb.__pglite) {
    await globalForDb.__pglite.close();
  }
  if (globalForDb.__pgPool) {
    await globalForDb.__pgPool.end();
  }
  globalForDb.__pglite = undefined;
  globalForDb.__pgPool = undefined;
  globalForDb.__dbInitPromise = undefined;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[]
): Promise<QueryResult<T>> {
  await ensureDbReady();
  if (globalForDb.__pgPool) {
    return wrapPgClient(globalForDb.__pgPool).query<T>(text, params);
  }
  if (globalForDb.__pglite) {
    return wrapPglite(globalForDb.__pglite).query<T>(text, params);
  }
  throw new Error('Database not initialized');
}

const RETRYABLE_PG_CODES = new Set(['40001', '40P01', '55P03']);

export async function withTransaction<T>(
  fn: (client: DbClient) => Promise<T>,
  maxRetries = 3
): Promise<T> {
  await ensureDbReady();

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      if (globalForDb.__pgPool) {
        const client = await globalForDb.__pgPool.connect();
        const wrapped = wrapPgClient(client);
        try {
          await client.query('BEGIN');
          const result = await fn(wrapped);
          await client.query('COMMIT');
          return result;
        } catch (err) {
          await client.query('ROLLBACK').catch(() => undefined);
          throw err;
        } finally {
          client.release();
        }
      }

      if (globalForDb.__pglite) {
        return await globalForDb.__pglite.transaction(async (tx) => {
          const wrapped: DbClient = {
            async query<R extends QueryResultRow = QueryResultRow>(text: string, params?: unknown[]) {
              const res = await tx.query<R>(text, params);
              return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
            },
            async exec(sql: string) {
              await tx.exec(sql);
            },
          };
          return await fn(wrapped);
        });
      }

      throw new Error('Database not initialized');
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code && RETRYABLE_PG_CODES.has(code) && attempt < maxRetries) {
        const backoffMs = 20 * attempt + Math.floor(Math.random() * 25);
        await new Promise((r) => setTimeout(r, backoffMs));
        continue;
      }
      throw err;
    }
  }

  throw new Error('Transaction failed after maximum retries');
}

export async function healthCheck(): Promise<{
  ok: boolean;
  latencyMs: number;
  engine: 'postgres' | 'pglite';
}> {
  const start = Date.now();
  try {
    await query('SELECT 1 AS ok');
    return {
      ok: true,
      latencyMs: Date.now() - start,
      engine: globalForDb.__dbEngine ?? 'pglite',
    };
  } catch (err) {
    logger.error('db.health_failed', 'Database health check failed', {
      error: err instanceof Error ? err.message : String(err),
    });
    return {
      ok: false,
      latencyMs: Date.now() - start,
      engine: globalForDb.__dbEngine ?? 'pglite',
    };
  }
}
