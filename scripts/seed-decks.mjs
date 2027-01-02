// Adds the first decks of the site. Running it again never changes the ones already there.
import path from 'path';
import { fileURLToPath } from 'url';
import pg from 'pg';
import dotenv from 'dotenv';
import { STARTER_DECKS } from './starter-decks.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: path.join(root, '.env.local'), quiet: true });
dotenv.config({ path: path.join(root, '.env'), quiet: true });

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required');
const client = new pg.Client({
  connectionString: url,
  ssl: url.includes('localhost') ? false : { rejectUnauthorized: false }
});

await client.connect();
try {
  let added = 0;
  for (const deck of STARTER_DECKS) {
    const columns = Object.keys(deck);
    const { rowCount } = await client.query(
      `INSERT INTO decks (${columns.join(', ')}) VALUES (${columns.map((_column, i) => `$${i + 1}`).join(', ')})
       ON CONFLICT (slug) DO NOTHING`,
      Object.values(deck)
    );
    added += rowCount;
  }
  console.log(`${added} decks added, ${STARTER_DECKS.length - added} already there.`);
} finally {
  await client.end();
}
