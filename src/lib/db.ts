import { Pool, type PoolClient } from "pg";

type G = typeof globalThis & { __eumrPool?: Pool; __eumrPublicPool?: Pool };
const g = globalThis as G;

/** Application pool: role eumr_app (NOBYPASSRLS). Every query runs inside withUser(). */
export function appPool(): Pool {
  if (!g.__eumrPool) {
    if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not configured");
    g.__eumrPool = new Pool({ connectionString: process.env.DATABASE_URL, max: 10, idleTimeoutMillis: 30_000 });
  }
  return g.__eumrPool;
}

/** Public read-model pool: role eumr_public, SELECT on pub.* only. */
export function publicPool(): Pool {
  if (!g.__eumrPublicPool) {
    if (!process.env.DATABASE_PUBLIC_URL) throw new Error("DATABASE_PUBLIC_URL is not configured");
    g.__eumrPublicPool = new Pool({ connectionString: process.env.DATABASE_PUBLIC_URL, max: 4 });
  }
  return g.__eumrPublicPool;
}

export type Db = PoolClient;

/**
 * Runs `fn` in a transaction with `app.user_id` set (transaction-local), so that row-level security
 * applies to every statement. `userId = null` means anonymous: all private tables return nothing.
 */
export async function withUser<T>(userId: string | null, fn: (db: Db) => Promise<T>): Promise<T> {
  const client = await appPool().connect();
  try {
    await client.query("begin");
    await client.query("select set_config('app.user_id', $1, true)", [userId ?? ""]);
    const out = await fn(client);
    await client.query("commit");
    return out;
  } catch (e) {
    await client.query("rollback").catch(() => undefined);
    throw e;
  } finally {
    client.release();
  }
}

/** Calls that need no user context (security-definer auth helpers). */
export async function withSystem<T>(fn: (db: Db) => Promise<T>): Promise<T> {
  return withUser(null, fn);
}
