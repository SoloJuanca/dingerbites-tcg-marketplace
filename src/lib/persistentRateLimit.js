import { createHash } from 'crypto';
import { query, withTransaction } from './db/index';

export const HOUR_MS = 60 * 60 * 1000;
export const DAY_MS = 24 * HOUR_MS;

const hashKey = (key) => createHash('sha256').update(key).digest('hex');

/**
 * Limits kept in PostgreSQL. The ones in rateLimit.js live in the memory of each server, so
 * they do not stop a distributed attack; these do, at the cost of a write.
 *
 * All rules are checked together: if one is used up, none is spent.
 * @param {{ key: string, limit: number, windowMs: number }[]} rules
 * @returns {Promise<{ allowed: boolean, blockedKey?: string }>}
 */
export async function consumeRateLimits(rules) {
  // Always in the same order, so two requests never wait for each other.
  const hashed = rules
    .map((rule) => ({ ...rule, hash: hashKey(rule.key) }))
    .sort((a, b) => (a.hash < b.hash ? -1 : 1));

  try {
    await withTransaction(async (client) => {
      for (const { key, hash, limit, windowMs } of hashed) {
        const { rowCount } = await client.query(
          `INSERT INTO rate_limits AS r (key_hash, count, reset_at)
           VALUES ($1, 1, NOW() + $2 * INTERVAL '1 millisecond')
           ON CONFLICT (key_hash) DO UPDATE SET
             count = CASE WHEN r.reset_at <= NOW() THEN 1 ELSE r.count + 1 END,
             reset_at = CASE WHEN r.reset_at <= NOW() THEN EXCLUDED.reset_at ELSE r.reset_at END
           WHERE r.reset_at <= NOW() OR r.count < $3`,
          [hash, windowMs, limit]
        );
        if (rowCount === 0) throw Object.assign(new Error('Rate limited'), { blockedKey: key });
      }
    });
  } catch (error) {
    if (error.blockedKey) return { allowed: false, blockedKey: error.blockedKey };
    throw error;
  }

  if (Math.random() < 0.05) {
    await query('DELETE FROM rate_limits WHERE reset_at < NOW()').catch((error) =>
      console.error('Could not clean up expired rate limits:', error)
    );
  }
  return { allowed: true };
}

/** Gives back one use of each rule. */
export async function refundRateLimits(rules) {
  await query('UPDATE rate_limits SET count = GREATEST(0, count - 1) WHERE key_hash = ANY($1)', [
    rules.map(({ key }) => hashKey(key))
  ]);
}

/** Sets the rules back to zero. */
export async function clearRateLimits(rules) {
  await query('DELETE FROM rate_limits WHERE key_hash = ANY($1)', [rules.map(({ key }) => hashKey(key))]);
}
