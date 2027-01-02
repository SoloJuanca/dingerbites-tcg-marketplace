import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { query, getPool } from '../db/index.js';
import { createUser } from '../db/users.js';
import { createVendor } from '../db/vendors.js';
import { upsertCard } from '../db/cards.js';
import { createOffer } from '../db/offers.js';
import { GAMES, getGameBySlug, getGameCatalogHref } from '../games.js';
import { getGameLanding } from '../gameLanding.js';

const pokemon = getGameBySlug('pokemon');
const magic = getGameBySlug('magic');
const names = (cards) => cards.map((card) => card.name).sort();
let vendor;

const newCard = (id, categoryId, groupId, name) =>
  upsertCard({ tcg_product_id: id, tcg_category_id: categoryId, tcg_group_id: groupId, tcg_group_name: `Set ${groupId}`, name });

before(async () => {
  await query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  execFileSync('node', ['scripts/migrate.mjs'], { env: process.env, stdio: 'pipe' });
  const user = await createUser({
    email: 'seller@example.com', password_hash: 'x', first_name: 'Ana', last_name: 'Ruiz', role: 'vendor'
  });
  vendor = await createVendor({ userId: user.id, displayName: 'Cartas MX', slug: 'cartas-mx' });
  // Only offers that buyers may see count. The platform's own offers always do.
  await query('UPDATE vendors SET is_platform = true WHERE id = $1', [vendor.id]);

  const pikachu = await newCard(1, 3, 10, 'Pikachu');
  const box = await newCard(2, 3, 20, 'Booster Box');
  await newCard(3, 3, 20, 'Mew');
  await newCard(4, 1, 30, 'Black Lotus');
  await createOffer({ card_id: pikachu.id, vendor_id: vendor.id, price: 50, stock_quantity: 1 });
  await createOffer({ card_id: box.id, vendor_id: vendor.id, price: 2000, stock_quantity: 1, condition: 'SEALED' });
});

after(() => getPool().end());

test('every game has its own address and category', () => {
  const slugs = GAMES.map((game) => game.slug);
  const categories = GAMES.flatMap((game) => game.tcgCategoryIds);
  assert.equal(new Set(slugs).size, GAMES.length);
  assert.equal(new Set(categories).size, categories.length);
  assert.ok(slugs.every((slug) => /^[a-z0-9-]+$/.test(slug)));
  assert.equal(getGameBySlug('toString'), null);
});

test('catalog links keep the game and add filters', () => {
  assert.equal(getGameCatalogHref(pokemon), '/catalog?tcgCategoryId=3');
  assert.equal(getGameCatalogHref(pokemon, { tcgGroupId: 20 }), '/catalog?tcgCategoryId=3&tcgGroupId=20');
});

test('a game with offers shows only its own cards for sale', async () => {
  const landing = await getGameLanding(pokemon);
  assert.equal(landing.hasOffers, true);
  assert.deepEqual(names(landing.cards), ['Booster Box', 'Pikachu']);
  assert.deepEqual(names(landing.sealed), ['Booster Box']);
  assert.deepEqual(landing.sets, [
    { id: 20, name: 'Set 20', count: 2 },
    { id: 10, name: 'Set 10', count: 1 }
  ]);
});

test('a game without offers shows its catalog, and one without cards is empty', async () => {
  const withoutOffers = await getGameLanding(magic);
  assert.equal(withoutOffers.hasOffers, false);
  assert.deepEqual(names(withoutOffers.cards), ['Black Lotus']);

  assert.deepEqual(await getGameLanding(getGameBySlug('riftbound')), {
    hasOffers: false, cards: [], sealed: [], sets: [], decks: []
  });
});
