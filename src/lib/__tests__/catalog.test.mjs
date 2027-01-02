import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { query, getPool } from '../db/index.js';
import * as catalog from '../db/catalog.js';
import { runCatalogSync } from '../catalogSync.js';
import { getCardWithOffers, listCardSlugs } from '../db/cards.js';
import { createOffer } from '../db/offers.js';
import { getUsdToMxn } from '../exchangeRate.js';
import { finishOfPrinting, pickMainPrice } from '../printing.js';
import { searchCards, getCategoryFacetCounts } from '../search/catalogSearch.js';

// A small copy of tcgcsv, in its real format.
const product = (productId, name, number) => ({
  productId, name, imageUrl: `https://img/${productId}.jpg`,
  extendedData: number ? [{ name: 'Number', value: number }, { name: 'Rarity', value: 'Rare' }] : []
});
const price = (productId, subTypeName, marketPrice) => ({
  productId, subTypeName, marketPrice, lowPrice: 1, midPrice: 2, highPrice: 3, directLowPrice: null
});
const set = (groupId, name, publishedOn, modifiedOn = 'a') => ({
  groupId, name, abbreviation: name.slice(0, 3).toUpperCase(), publishedOn, modifiedOn
});
let source, requests;
const realFetch = globalThis.fetch;

function answer(url) {
  const path = url.replace('https://tcgcsv.com', '');
  if (url.startsWith('https://api.frankfurter.dev')) return source.rate;
  if (path === '/last-updated.txt') return source.build;
  return source[path];
}

beforeEach(() => {
  requests = [];
  globalThis.fetch = async (url) => {
    requests.push(url.replace('https://tcgcsv.com/tcgplayer', ''));
    const body = answer(url);
    if (body === undefined) return new Response('', { status: 404 });
    if (typeof body === 'number') return new Response('', { status: body });
    if (typeof body === 'string') return new Response(body);
    return Response.json(Array.isArray(body) ? { success: true, errors: [], results: body } : body);
  };
});

before(async () => {
  await query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  execFileSync('node', ['scripts/migrate.mjs'], { env: process.env, stdio: 'pipe' });
  await query(`WITH owner AS (INSERT INTO users (email, password_hash, first_name, last_name, role) VALUES ('admin@example.com', 'x', 'Ana', 'Ruiz', 'admin') RETURNING id)
    INSERT INTO vendors (user_id, display_name, slug, is_platform, status)
    SELECT id, 'Dingerbites', 'dingerbites', true, 'active' FROM owner`);
  await query('UPDATE tcg_games SET is_enabled = (category_id = 3)');
  source = {
    rate: { date: '2027-01-01', base: 'USD', quote: 'MXN', rate: 18 },
    build: '2026-12-31T20:06:16+0000',
    '/tcgplayer/categories': [
      { categoryId: 3, name: 'Pokemon', displayName: 'Pokémon' },
      { categoryId: 2, name: 'YuGiOh', displayName: 'YuGiOh' }
    ],
    '/tcgplayer/3/groups': [set(10, 'Base Set', '1999-01-09T00:00:00'), set(11, 'Silver Tempest', '2022-11-11T00:00:00')],
    '/tcgplayer/3/10/products': [product(100, 'Charizard', '4/102'), product(101, 'Base Set Booster Box')],
    '/tcgplayer/3/10/prices': [price(100, 'Holofoil', 300), price(100, '1st Edition Holofoil', 5000), price(101, 'Normal', null)],
    '/tcgplayer/3/11/products': [product(110, 'Lugia V', '138/195')],
    '/tcgplayer/3/11/prices': [price(110, 'Holofoil', 0.2)]
  };
});

after(async () => {
  globalThis.fetch = realFetch;
  await getPool().end();
});

test('printings', () => {
  assert.equal(finishOfPrinting('Reverse Holofoil'), 'reverse_holo');
  assert.equal(finishOfPrinting('1st Edition Holofoil'), 'foil');
  assert.equal(finishOfPrinting('Unlimited'), 'normal');
  const prices = [{ printing: 'Foil', market_usd: 1 }, { printing: 'Normal', market_usd: 5 }, { printing: 'X', market_usd: null }];
  assert.equal(pickMainPrice(prices).printing, 'Normal');
  assert.equal(pickMainPrice([prices[0], prices[2]]).printing, 'Foil');
  assert.equal(pickMainPrice([prices[2]]), null);
});

test('the first sync imports only enabled games', async () => {
  const result = await runCatalogSync({ budgetMs: 5000 });
  assert.deepEqual(result, { updated_sets: 2, failed_sets: 0, is_finished: true, exchange_rate_error: null });
  assert.deepEqual(await getUsdToMxn(), { rate: 18, day: '2027-01-01' });
  assert.deepEqual((await catalog.listEnabledGames()).map((game) => game.name), ['Pokémon']);
  assert.deepEqual((await catalog.listSets(3)).map((item) => item.name), ['Silver Tempest', 'Base Set']);
  const status = await catalog.getCatalogStatus();
  assert.equal(status.pending_sets, 0);
  assert.equal(status.games.find((game) => game.category_id === 2).is_enabled, false);

  const card = await catalog.getListableCard(100);
  assert.equal(card.slug, 'charizard-100');
  assert.equal(card.collector_number, '4/102');
  assert.equal(card.market_price_usd, 300);
  assert.deepEqual(card.printings.map((item) => [item.printing, item.market_mxn]), [['1st Edition Holofoil', 90000], ['Holofoil', 5400]]);
});

test('the suggested price has a minimum, and is never invented', async () => {
  const [lugia] = (await catalog.getListableCard(110)).printings;
  assert.equal(lugia.market_mxn, 3.6);
  assert.equal(lugia.suggested_mxn, 18);
  const [box] = (await catalog.getListableCard(101)).printings;
  assert.equal(box.market_mxn, null);
  assert.equal(box.suggested_mxn, null);
  assert.equal(await catalog.getListableCard(999), null);
});

test('a build already imported is not downloaded again', async () => {
  await runCatalogSync({ budgetMs: 5000 });
  assert.deepEqual(requests.filter((url) => url.startsWith('/')), []);
});

test('two printings are two offers, and the catalog lists only cards with stock', async () => {
  const card = await catalog.getListableCard(100);
  const { rows: [vendor] } = await query('SELECT id FROM vendors');
  const offer = { card_id: card.id, vendor_id: vendor.id, price: 5000, stock_quantity: 1 };
  const first = await createOffer({ ...offer, printing: 'Holofoil' });
  const second = await createOffer({ ...offer, printing: '1st Edition Holofoil', price: 90000 });
  assert.notEqual(first.id, second.id);
  assert.equal(second.finish, 'foil');
  assert.equal((await createOffer({ ...offer, printing: 'Holofoil', price: 4900 })).id, first.id);

  const { offers, printings } = await getCardWithOffers(card.slug);
  assert.deepEqual(offers.map((item) => item.printing), ['Holofoil', '1st Edition Holofoil']);
  assert.equal(printings.length, 2);
  assert.deepEqual((await searchCards({})).products.map((item) => item.name), ['Charizard']);
  const all = (await searchCards({ inStockOnly: 'false' })).products;
  assert.equal(all.length, 3);
  assert.equal(all.find((item) => item.name === 'Lugia V').price, 3.6);
  assert.deepEqual((await getCategoryFacetCounts()).tcgCategories.map((item) => item.count), [1]);
  assert.equal((await listCardSlugs(10)).length, 1);
});

test('the next build updates prices, asks for products only when needed and keeps history', async () => {
  source.build = '2027-01-01T20:06:16+0000';
  source['/tcgplayer/3/10/prices'] = [price(100, 'Holofoil', 310), price(101, 'Normal', 20)];
  source['/tcgplayer/3/11/prices'] = [price(110, 'Holofoil', 0.2), price(111, 'Normal', 1)];
  source['/tcgplayer/3/11/products'].push(product(111, 'Serperior VSTAR', '008/195'));
  await runCatalogSync({ budgetMs: 5000 });
  assert.equal(requests.includes('/3/10/products'), false);
  assert.equal(requests.includes('/3/11/products'), true);

  const card = await catalog.getListableCard(100);
  assert.deepEqual(card.printings.map((item) => item.market_usd), [310]);
  assert.equal(card.market_price_usd, 310);
  assert.ok(await catalog.getListableCard(111));
  const history = async () => (await query('SELECT market_usd FROM card_price_history ORDER BY day')).rows.map((row) => row.market_usd);
  assert.deepEqual(await history(), [310]);

  source.build = '2027-01-02T20:06:16+0000';
  await runCatalogSync({ budgetMs: 5000 });
  assert.deepEqual(await history(), [310]);
  source.build = '2027-01-03T20:06:16+0000';
  source['/tcgplayer/3/10/prices'][0].marketPrice = 290;
  await runCatalogSync({ budgetMs: 5000 });
  assert.deepEqual(await history(), [310, 290]);
});

test('one broken set does not stop the others nor lose its prices', async () => {
  source.build = '2027-01-04T20:06:16+0000';
  source.rate = 500;
  source['/tcgplayer/3/10/prices'] = [];
  const result = await runCatalogSync({ budgetMs: 5000 });
  assert.equal(result.updated_sets, 1);
  assert.equal(result.failed_sets, 1);
  assert.ok(result.exchange_rate_error);
  assert.equal((await getUsdToMxn()).rate, 18);
  assert.equal((await catalog.getListableCard(100)).market_price_usd, 290);
  assert.equal((await catalog.getCatalogStatus()).pending_sets, 1);
});

test('when the source refuses, the sync stops and can continue later', async () => {
  source.build = '2027-01-05T20:06:16+0000';
  source['/tcgplayer/3/10/prices'] = [price(100, 'Holofoil', 290)];
  source['/tcgplayer/3/11/prices'] = 429;
  await query('UPDATE tcg_sets SET retry_at = NULL');
  await assert.rejects(runCatalogSync({ budgetMs: 5000 }), { status: 429 });
  source['/tcgplayer/3/11/prices'] = [price(110, 'Holofoil', 0.3)];
  const result = await runCatalogSync({ budgetMs: 5000 });
  assert.equal(result.is_finished, true);
  assert.equal((await catalog.getCatalogStatus()).pending_sets, 0);
});

test('without time left nothing is imported, and a disabled game cannot be listed', async () => {
  source.build = '2027-01-06T20:06:16+0000';
  assert.equal((await runCatalogSync({ budgetMs: 0 })).is_finished, false);
  await catalog.setGameEnabled(3, false);
  assert.equal(await catalog.getListableCard(100), null);
  assert.deepEqual(await catalog.listSets(3), []);
});
