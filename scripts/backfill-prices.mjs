// Downloads the past prices of TCGplayer, one day a week since February 2024, and saves them.
// Run it once after the first import of the catalog, and again after turning on another game.
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import pg from 'pg';
import { backfillPrices } from '../src/lib/priceArchive.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: path.join(root, '.env.local'), quiet: true });
dotenv.config({ path: path.join(root, '.env'), quiet: true });

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error('DATABASE_URL is required');
  process.exit(1);
}
const pool = new pg.Pool({
  connectionString,
  ssl: connectionString.includes('localhost') ? false : { rejectUnauthorized: false }
});
try {
  const { weeks, unavailable } = await backfillPrices(pool, { log: console.log });
  console.log(`Done: ${weeks} weeks saved.${unavailable.length > 0 ? ` Not available: ${unavailable.join(', ')}.` : ''}`);
} catch (error) {
  console.error(`${error.message}. Run it again to continue.`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
