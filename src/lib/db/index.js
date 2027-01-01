import pg from 'pg';

const { Pool, types } = pg;

// pg returns NUMERIC and BIGINT as strings. Every amount here is NUMERIC(12,x) and every
// BIGINT is a TCG id or a count, so all of them fit in a JS number without losing precision.
types.setTypeParser(types.builtins.NUMERIC, Number);
types.setTypeParser(types.builtins.INT8, Number);

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Ids arrive from URLs and bodies: check them first so a bad one is "not found", not a SQL error. */
export function isUuid(value) {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

export function toPage(value) {
  return Math.max(1, Math.floor(Number(value)) || 1);
}

export function toLimit(value, fallback = 20, max = 100) {
  return Math.min(max, Math.max(1, Math.floor(Number(value)) || fallback));
}

export function buildPagination(total, page, limit) {
  const totalPages = Math.ceil(total / limit);
  return {
    total,
    totalPages,
    currentPage: page,
    page,
    limit,
    hasNextPage: page < totalPages,
    hasPrevPage: page > 1
  };
}

let pool = null;

export function isDatabaseConfigured() {
  return Boolean(process.env.DATABASE_URL);
}

export function getPool() {
  if (!isDatabaseConfigured()) {
    throw new Error('DATABASE_URL is not configured');
  }
  if (!pool) {
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.DATABASE_URL?.includes('localhost')
        ? false
        : { rejectUnauthorized: false },
      max: 10
    });
  }
  return pool;
}

export async function query(text, params = []) {
  const client = getPool();
  return client.query(text, params);
}

export async function withTransaction(callback) {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export function mapRow(row) {
  if (!row) return null;
  return { ...row };
}
