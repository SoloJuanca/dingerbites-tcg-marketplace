import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import SevenZip from '7z-wasm';
import { query, getPool } from '../db/index.js';
import * as catalog from '../db/catalog.js';
import { getPriceHistory, markWeekComplete } from '../db/priceHistory.js';
import { createOffer } from '../db/offers.js';
import { backfillPrices, readArchive } from '../priceArchive.js';
import { weekDay, weekPosition } from '../priceWeeks.js';
import { getCategoryFacetCounts, searchCards } from '../search/catalogSearch.js';

const realFetch = globalThis.fetch;
const price = (productId, subTypeName, marketPrice) => ({ productId, subTypeName, marketPrice });
const requests = [];
let archives;

/** An archive like those of tcgcsv: 7z with PPMd, one file per set. */
async function makeArchive(day, sets) {
  const sevenZip = await SevenZip({ print() {} });
  for (const [path, results] of Object.entries(sets)) {
    sevenZip.FS.mkdirTree(`${day}/${path}`);
    sevenZip.FS.writeFile(`${day}/${path}/prices`, JSON.stringify({ success: true, errors: [], results }));
  }
  sevenZip.callMain(['a', 'out.7z', '-m0=PPMd', day]);
  return sevenZip.FS.readFile('out.7z');
}

const weeksOf = async (productId) => (await query(
  'SELECT w.printing, w.market_usd FROM card_price_weeks w JOIN cards c ON c.id = w.card_id WHERE c.tcg_product_id = $1 ORDER BY 1',
  [productId]
)).rows;
const importSet = (version, prices, extendedData = [{ name: 'Rarity', value: 'Rare' }, { name: 'HP', value: '120' }]) => catalog.saveSet(
  { group_id: 10, category_id: 3, name: 'Base Set', game_name: 'Pokemon', source_modified_on: 'a' },
  { version: new Date(version), prices, products: [{ productId: 100, name: 'Charizard', extendedData }] }
);

before(async () => {
  await query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  execFileSync('node', ['scripts/migrate.mjs'], { env: process.env, stdio: 'pipe' });
  await query('UPDATE tcg_games SET is_enabled = (category_id = 3)');
  await query(`INSERT INTO exchange_rates (base, quote, day, rate) VALUES ('USD', 'MXN', '2024-03-01', 20)`);
  await catalog.saveSets(3, [{ groupId: 10, name: 'Base Set' }], new Date());
  archives = {
    '2024-02-08': await makeArchive('2024-02-08', { '3/10': [price(100, 'Holofoil', 10), price(999, 'Normal', 1)], '1/5': [price(100, 'Foil', 7)] }),
    '2024-02-15': await makeArchive('2024-02-15', { '3/10': [price(100, 'Holofoil', null), price(100, 'Normal', 2.5)] }),
    '2024-02-22': await makeArchive('2024-02-22', { '3/10': [price(100, 'Holofoil', 12345.67)], '1/5': [] })
  };
});

beforeEach(() => {
  requests.length = 0;
  globalThis.fetch = async (url) => {
    const day = url.match(/prices-(.+)\.ppmd\.7z$/)[1];
    requests.push(day);
    return archives[day] ? new Response(archives[day]) : new Response('', { status: 404 });
  };
});

after(async () => {
  globalThis.fetch = realFetch;
  await getPool().end();
});

test('one day a week is kept', () => {
  assert.equal(weekPosition('2024-02-08'), 1);
  assert.equal(weekPosition('2024-02-09'), null);
  assert.equal(weekPosition('2024-02-01'), null);
  assert.equal(weekDay(weekPosition('2026-12-31')), '2026-12-31');
});

test('reads only the games asked for, and says when an archive is broken', async () => {
  const prices = await readArchive(archives['2024-02-08'], '2024-02-08', [3, 89]);
  assert.deepEqual(prices.map((item) => item.productId), [100, 999]);
  await assert.rejects(readArchive(new Uint8Array([1, 2, 3]), '2024-02-08', [3]), /could not be opened/);
});

test('needs the catalog first', async () => {
  await assert.rejects(backfillPrices(getPool()), /Import the catalog first/);
});

test('the daily sync keeps the card data and the price of each week', async () => {
  await importSet('2024-02-29T20:00:00Z', [price(100, 'Holofoil', 30)]);
  assert.deepEqual(await weeksOf(100), [{ printing: 'Holofoil', market_usd: [null, null, null, 30] }]);
  await importSet('2024-03-01T20:00:00Z', [price(100, 'Holofoil', 31)]);
  assert.equal((await weeksOf(100))[0].market_usd.length, 4);
  const { rows: [card] } = await query('SELECT attributes FROM cards WHERE tcg_product_id = 100');
  assert.deepEqual(card.attributes, { HP: '120' });
  await query(`UPDATE tcg_sets SET prices_version = '2024-02-29T20:00:00Z'`);
  await markWeekComplete(new Date('2024-02-29T20:00:00Z'));
  assert.equal((await query('SELECT * FROM price_weeks')).rows.length, 1);
});

test('fills the past without replacing what is saved, and never downloads twice', async () => {
  const until = new Date('2024-03-07T12:00:00Z');
  const first = await backfillPrices(getPool(), { until, pauseMs: 0 });
  assert.deepEqual(first, { weeks: 3, unavailable: ['2024-03-07'] });
  assert.deepEqual(requests, ['2024-03-07', '2024-02-22', '2024-02-15', '2024-02-08']);
  assert.deepEqual((await weeksOf(100)).map((row) => [row.printing, row.market_usd.map((usd) => usd && Number(usd.toFixed(2)))]), [
    ['Holofoil', [10, null, 12345.67, 30]], ['Normal', [null, 2.5]]
  ]);
  requests.length = 0;
  await backfillPrices(getPool(), { until, pauseMs: 0 });
  assert.deepEqual(requests, ['2024-03-07']);
});

test('the history joins weekly, daily and current prices, in pesos of today', async () => {
  const { rows: [{ id }] } = await query('SELECT id FROM cards WHERE tcg_product_id = 100');
  await query(`INSERT INTO card_price_history (card_id, printing, day, market_usd) VALUES ($1, 'Holofoil', '2024-02-29', 29), ($1, 'Holofoil', '2024-02-27', 28)`, [id]);
  const { currency, series } = await getPriceHistory(id);
  assert.equal(currency, 'MXN');
  assert.deepEqual(series.map((item) => item.printing), ['Normal', 'Holofoil']);
  assert.deepEqual(series[1].points, [
    { day: '2024-02-08', price: 200 }, { day: '2024-02-22', price: 246913.4 }, { day: '2024-02-27', price: 560 },
    { day: '2024-02-29', price: 580 }, { day: '2024-03-01', price: 620 }
  ]);
});

test('the catalog filters by rarity, and by condition and language of the same offer', async () => {
  const { rows: [vendor] } = await query(`WITH owner AS (INSERT INTO users (email, password_hash, first_name, last_name, role) VALUES ('a@example.com', 'x', 'Ana', 'Ruiz', 'admin') RETURNING id)
    INSERT INTO vendors (user_id, display_name, slug, is_platform, status) SELECT id, 'D', 'd', true, 'active' FROM owner RETURNING id`);
  const { rows: [{ id }] } = await query('SELECT id FROM cards WHERE tcg_product_id = 100');
  for (const [condition, language] of [['NM', 'EN'], ['LP', 'JA']]) {
    await createOffer({ card_id: id, vendor_id: vendor.id, condition, language, printing: 'Holofoil', price: 10, stock_quantity: 1 });
  }
  const count = async (filters) => (await searchCards(filters)).total;
  assert.equal(await count({ condition: 'NM', language: 'EN' }), 1);
  assert.equal(await count({ condition: 'NM', language: 'JA' }), 0);
  assert.equal(await count({ language: 'JA', rarity: 'rare', minPrice: '5' }), 1);
  assert.equal(await count({ rarity: 'common,leader' }), 0);
  const [product] = (await searchCards({ rarity: 'rare' })).products;
  assert.deepEqual([product.conditions, product.languages], [['LP', 'NM'], ['EN', 'JA']]);
  await query(`UPDATE cards SET rarity = 'L', tcg_category_id = 68`);
  assert.equal(await count({ rarity: 'leader' }), 1);
  assert.equal(await count({ rarity: 'land' }), 0);
  assert.deepEqual((await getCategoryFacetCounts()).rarities, [{ value: 'leader', label: 'Líder' }]);
});
