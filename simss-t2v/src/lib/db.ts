import sql from 'mssql';

/**
 * Single shared connection pool for the whole Node process.
 *
 * Next.js reloads route modules on every edit in development. Caching the pool
 * on globalThis keeps one pool across those reloads instead of opening a new
 * one per hot reload and exhausting the SQL Server connection limit.
 */

declare global {
  // eslint-disable-next-line no-var
  var __t2vPool: sql.ConnectionPool | undefined;
  // eslint-disable-next-line no-var
  var __t2vPoolPromise: Promise<sql.ConnectionPool> | undefined;
}

function readConfig(): sql.config {
  const required = {
    DB_SERVER: process.env.DB_SERVER,
    DB_NAME: process.env.DB_NAME,
    DB_USER: process.env.DB_USER,
    DB_PASSWORD: process.env.DB_PASSWORD,
  };

  const missing = Object.entries(required)
    .filter(([, value]) => !value)
    .map(([key]) => key);

  if (missing.length > 0) {
    // Fail loudly and early: a missing variable must not surface later as a
    // puzzling "Login failed for user ''" from the driver.
    throw new Error(
      `Database configuration is incomplete. Add these to .env.local: ${missing.join(', ')}`,
    );
  }

  const port = Number(process.env.DB_PORT ?? '1433');
  if (!Number.isInteger(port) || port <= 0) {
    throw new Error('DB_PORT must be a positive integer.');
  }

  return {
    server: required.DB_SERVER as string,
    port,
    database: required.DB_NAME as string,
    user: required.DB_USER as string,
    password: required.DB_PASSWORD as string,
    options: {
      encrypt: process.env.DB_ENCRYPT !== 'false',
      trustServerCertificate: process.env.DB_TRUST_SERVER_CERTIFICATE === 'true',
      enableArithAbort: true,
    },
    pool: {
      max: 10,
      min: 0,
      idleTimeoutMillis: 30_000,
    },
    connectionTimeout: 15_000,
    requestTimeout: 30_000,
  };
}

export async function getDbConnection(): Promise<sql.ConnectionPool> {
  if (globalThis.__t2vPool?.connected) return globalThis.__t2vPool;

  if (!globalThis.__t2vPoolPromise) {
    const pool = new sql.ConnectionPool(readConfig());

    pool.on('error', (poolError) => {
      console.error('SQL pool error:', poolError);
    });

    globalThis.__t2vPoolPromise = pool
      .connect()
      .then((connected) => {
        globalThis.__t2vPool = connected;
        return connected;
      })
      .catch((connectError) => {
        // Clear the cached promise so the next request retries instead of
        // reusing a rejected one forever.
        globalThis.__t2vPoolPromise = undefined;
        throw connectError;
      });
  }

  return globalThis.__t2vPoolPromise;
}

export { sql };
