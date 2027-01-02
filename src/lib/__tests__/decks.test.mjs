import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { query, getPool } from '../db/index.js';
import * as cart from '../db/cart.js';
import * as decks from '../db/decks.js';
import { createUser } from '../db/users.js';
import { createVendor } from '../db/vendors.js';
import { DECK_GAMES } from '../decks/games.js';
import { parseDeck } from '../decks/parseDeck.js';
import { pickOffers } from '../decks/pickOffers.js';
import { getListError, normalizeDeck } from '../decks/validateDeck.js';

const read = (game, list) =>
  parseDeck(list, game).cards.map((c) => [c.quantity, c.name, c.set, c.number, c.section].map((v) => v ?? '-').join('|'));

const GAME_IDS = Object.fromEntries(DECK_GAMES.map((game) => [game.slug, game.categoryId]));
const SETS = [
  [10, 'riftbound', 'Origins', 'OGN'], [20, 'pokemon', 'SV03: Obsidian Flames', 'OBF'], [21, 'pokemon', 'SV: Paldean Fates', 'PAF'],
  [22, 'pokemon', 'SVE: Scarlet & Violet Energies', 'SVE'], [30, 'one-piece', 'OP01', 'OP01'],
  [40, 'magic', 'Double Masters 2022', '2X2'], [41, 'magic', 'World Championship Decks', 'WCD']
];
let nextProduct = 1;
let buyer, sellers;

async function addCard(setId, name, number) {
  const [, game, setName] = SETS.find(([id]) => id === setId);
  const id = nextProduct++;
  const { rows } = await query(
    `INSERT INTO cards (tcg_product_id, tcg_category_id, tcg_group_id, tcg_group_name, name, slug, collector_number)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
    [id, GAME_IDS[game], setId, setName, name, `card-${id}`, number]
  );
  return rows[0];
}

async function sell(seller, card, price, stock = 4, condition = 'NM') {
  const { rows } = await query(
    `INSERT INTO offers (card_id, vendor_id, condition, price, stock_quantity) VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [card.id, sellers[seller].id, condition, price, stock]
  );
  return rows[0];
}

async function quote(game, list, options = {}) {
  const result = await decks.quoteDeck({ game, list, saveOnShipping: false, ...options });
  return result.lines.map((line) => ({
    found: line.found, names: line.picks.map((pick) => pick.name), guess: line.isGuess, missing: line.missingReason
  }));
}

before(async () => {
  await query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  execFileSync('node', ['scripts/migrate.mjs'], { env: process.env, stdio: 'pipe' });
  for (const [id, game, name, abbreviation] of SETS) {
    await query('INSERT INTO tcg_sets (group_id, category_id, name, abbreviation) VALUES ($1, $2, $3, $4)', [id, GAME_IDS[game], name, abbreviation]);
  }
  sellers = {};
  for (const key of ['a', 'b']) {
    const user = await createUser({ email: `${key}@example.com`, password_hash: 'x', first_name: key, last_name: key, role: 'vendor' });
    const vendor = await createVendor({ userId: user.id, displayName: key, slug: key });
    await query("UPDATE vendors SET status = 'active', charges_enabled = true WHERE id = $1", [vendor.id]);
    sellers[key] = vendor;
  }
  buyer = await createUser({ email: 'buyer@example.com', password_hash: 'x', first_name: 'B', last_name: 'B' });
});

after(() => getPool().end());

test('reads Riftbound lists by name and by code', () => {
  assert.deepEqual(read('riftbound', 'Legend:\n1 Jinx, Loose Cannon\n\nMainDeck:\n3 Jinx, Demolitionist (OGN-030a)\n\nSideboard:\n2 Get Excited!'), [
    '1|Jinx, Loose Cannon|-|-|main', '3|Jinx, Demolitionist|OGN|030a|main', '2|Get Excited!|-|-|side'
  ]);
  assert.deepEqual(read('riftbound', 'OGN-007-1 OGN-007-1 OGN-030-1'), ['2||OGN|007|main', '1||OGN|030|main']);
});

test('reads Pokémon Live and Limitless lists', () => {
  assert.deepEqual(
    read('pokemon', 'Pokémon: 2\n3 Charizard ex OBF 125\n1 Pikachu PR-SV 27 PH\n1 Charmander (PAF-7)\n2 Mewtwo GX\n\nTrainer: 1\n4 Ultra Ball SVI 196\n\nEnergy: 1\n5 Basic {R} Energy SVE 2\n\nTotal Cards: 60'),
    ['3|Charizard ex|OBF|125|pokemon', '1|Pikachu|SVP|27|pokemon', '1|Charmander|PAF|7|pokemon', '2|Mewtwo GX|-|-|pokemon',
      '4|Ultra Ball|SVI|196|trainer', '5|Basic Fire Energy|SVE|2|energy']
  );
});

test('reads One Piece lists', () => {
  assert.deepEqual(read('one-piece', '1xOP01-001\n4 OP01-016 Nami\n2 Roronoa Zoro (OP01-025)\n1xP-001\n3xST21-017_p1'), [
    '1||-|OP01-001|main', '4|Nami|-|OP01-016|main', '2|Roronoa Zoro|-|OP01-025|main', '1||-|P-001|main', '3||-|ST21-017|main'
  ]);
  assert.deepEqual(read('one-piece', '["OP01-001","OP01-016","OP01-016"]'), ['1||-|OP01-001|main', '2||-|OP01-016|main']);
});

test('reads Magic lists', () => {
  assert.deepEqual(
    read('magic', 'About\nName Burn\n\nDeck\n4 Lightning Bolt (2X2) 117\n4x Xenagos, God of Revels\n4 Xantid Swarm\n1 Fire // Ice [MH2] *F*\n1 Sol Ring (ltc) 284 *F* [Ramp]\n\n// Sideboard\n2 Pyroblast\nSB: 1 Duress\n\nMaybeboard\n1 Shock'),
    ['4|Lightning Bolt|2X2|117|main', '4|Xenagos, God of Revels|-|-|main', '4|Xantid Swarm|-|-|main', '1|Fire // Ice|MH2|-|main',
      '1|Sol Ring|LTC|284|main', '2|Pyroblast|-|-|side', '1|Duress|-|-|side']
  );
});

test('repeated cards are added up and unreadable lines are returned', () => {
  const { cards, unread } = parseDeck('2 Shock\r\n2 shock\n0 Opt\nmi deck favorito', 'magic');
  assert.deepEqual(cards.map((c) => c.quantity), [4]);
  assert.deepEqual(unread, ['0 Opt', 'mi deck favorito']);
  assert.match(getListError('magic', 'hola'), /No encontramos cartas/);
  assert.match(getListError('yugioh', '1 Kuriboh'), /juego/);
  assert.equal(getListError('magic', '1 Shock'), null);
});

test('buys from fewer sellers only when it is cheaper, and never drops a card', () => {
  const offer = (id, vendor_id, price, available = 4) => ({ id, vendor_id, price, available });
  const lines = [
    { quantity: 1, offers: [offer('a1', 'a', 10), offer('b1', 'b', 30)] },
    { quantity: 1, offers: [offer('b2', 'b', 20)] }
  ];
  assert.deepEqual([...pickOffers(lines, 0).sellers].sort(), ['a', 'b']);
  const together = pickOffers(lines, 89);
  assert.deepEqual([[...together.sellers], together.units, together.subtotal], [['b'], 2, 50]);
  lines[0].offers[1].price = 200;
  assert.equal(pickOffers(lines, 89).sellers.size, 2);

  const shared = offer('s', 'a', 5, 3); // main deck and sideboard ask for the same offer
  assert.equal(pickOffers([{ quantity: 2, offers: [shared] }, { quantity: 2, offers: [shared] }]).units, 3);
});

test('Magic and Riftbound accept any printing of the card', async () => {
  const bolt = await addCard(40, 'Lightning Bolt (Borderless)', '400');
  const fake = await addCard(41, 'Lightning Bolt', '1');
  await sell('a', bolt, 50, 1);
  await sell('b', fake, 1);
  assert.deepEqual(await quote('magic', '2 Lightning Bolt (M10) 146'), [
    { found: 1, names: ['Lightning Bolt (Borderless)'], guess: false, missing: 'no_stock' }
  ]);

  await sell('a', await addCard(40, 'Bind // Liberate', '9'), 1);
  await sell('a', await addCard(40, 'Bind', '8'), 5);
  await sell('a', await addCard(40, 'Fable of the Mirror-Breaker', '141'), 5);
  await sell('a', await addCard(40, 'Plains (293) - JP Full Art', '293'), 5);
  const names = (await quote('magic', '1 Bind\n1 Bind // Liberate\n1 Fable of the Mirror-Breaker // Reflection of Kiki-Jiki\n1 Plains')).map((l) => l.names[0]);
  assert.deepEqual(names, ['Bind', 'Bind // Liberate', 'Fable of the Mirror-Breaker', 'Plains (293) - JP Full Art']);
  // The name is in another language: the code finds the card.
  assert.equal((await quote('magic', '1 Relámpago (2X2) 400'))[0].found, 1);
});

test('Riftbound: names differ between sites and codes lead to every printing', async () => {
  await addCard(10, 'Jinx - Loose Cannon', '251/298');
  await sell('a', await addCard(10, 'Jinx - Loose Cannon (Overnumbered)', '301*/298'), 90);
  assert.equal((await quote('riftbound', '1 Jinx, Loose Cannon'))[0].found, 1);
  assert.equal((await quote('riftbound', '1 OGN-251'))[0].found, 1);
});

test('Pokémon: the number must match, except for trainers and energies', async () => {
  await sell('a', await addCard(20, 'Charizard ex - 125/197', '125/197'), 100);
  await sell('a', await addCard(21, 'Charizard ex - 054/091', '054/091'), 10);
  await sell('a', await addCard(21, 'Ultra Ball', '091/091'), 3);
  await sell('a', await addCard(22, 'Basic Fire Energy - 002', '002'), 2, 20);
  assert.deepEqual((await quote('pokemon', '1 Charizard ex OBF 125'))[0].names, ['Charizard ex - 125/197']);
  assert.equal((await quote('pokemon', '1 Charizard ex OBF 999'))[0].missing, 'unknown_card');
  assert.deepEqual(await quote('pokemon', '1 Charizard ex'), [
    { found: 1, names: ['Charizard ex - 054/091'], guess: true, missing: null }
  ]);
  const others = await quote('pokemon', 'Trainer: 4\n4 Ultra Ball SVI 196\nEnergy: 5\n5 Basic {R} Energy\n5 Fire Energy SVI 230');
  assert.deepEqual(others.map((line) => line.found), [4, 5, 5]);
});

test('One Piece: the number decides, in any art', async () => {
  await addCard(30, 'Nami (016)', 'OP01-016');
  await sell('a', await addCard(30, 'Nami (016) (Alternate Art)', 'OP01-016'), 40, 2);
  await sell('a', await addCard(30, 'Nami', 'OP01-099'), 1);
  assert.deepEqual(await quote('one-piece', '4xOP01-016'), [
    { found: 2, names: ['Nami (016) (Alternate Art)'], guess: false, missing: 'no_stock' }
  ]);
  const [withName, nameOnly] = await quote('one-piece', '1 OP01-016 Nami\n1 Nami');
  assert.deepEqual([withName.names[0], nameOnly.guess], ['Nami (016) (Alternate Art)', true]);
});

test('condition is respected, and offers not for sale never appear', async () => {
  const card = await addCard(40, 'Opt', '1');
  await sell('a', card, 1, 4, 'HP');
  const offer = await sell('b', card, 9, 1, 'LP');
  const line = async (options) => (await quote('magic', '2 Opt', options))[0];
  assert.deepEqual(await line(), { found: 1, names: ['Opt'], guess: false, missing: 'worse_condition' });
  assert.equal((await line({ minCondition: 'HP' })).found, 2);
  await query("UPDATE vendors SET status = 'suspended' WHERE id = $1", [sellers.b.id]);
  assert.equal((await line()).found, 0);
  await query("UPDATE vendors SET status = 'active' WHERE id = $1", [sellers.b.id]);
  await query('UPDATE offers SET reserved_quantity = 1 WHERE id = $1', [offer.id]);
  assert.equal((await line()).found, 0);
});

test('a deck goes into the cart up to the stock, adding to what was there', async () => {
  const card = await addCard(40, 'Ponder', '2');
  const other = await sell('a', await addCard(40, 'Brainstorm', '3'), 5, 4);
  const offer = await sell('a', card, 5, 3);
  await cart.addCartItem(buyer.id, offer.id, 1);
  const add = () => cart.addCartItems(buyer.id, [
    { offerId: offer.id, quantity: 4 }, { offerId: other.id, quantity: 2 }, { offerId: 'x', quantity: 1 }, { offerId: other.id, quantity: -1 }
  ]);
  assert.equal(await add(), 4);
  assert.equal(await add(), 2);
  assert.deepEqual((await cart.getCart(buyer.id)).items.map((item) => item.quantity), [3, 4]);
  await query('UPDATE offers SET stock_quantity = 1 WHERE id = $1', [offer.id]);
  assert.equal(await add(), 0); // never takes units out
  assert.equal((await cart.getCart(buyer.id)).items[0].quantity, 3);
});

test('the site only shows published lists', async () => {
  assert.ok(normalizeDeck({ game: 'magic', name: 'x', list: '1 Shock', source_url: 'javascript:alert(1)' }).error);
  assert.ok(normalizeDeck({ game: 'magic', name: ' ', list: '1 Shock' }).error);
  assert.ok(normalizeDeck(null).error);
  const { deck } = normalizeDeck({ game: 'magic', name: 'Mazo Ágil', list: '1 Shock', is_published: false });
  const created = await decks.createDeck(deck, buyer.id);
  assert.match(created.slug, /^mazo-agil-/);
  assert.equal(await decks.getPublishedDeck(created.slug), null);
  await decks.updateDeck(created.id, { ...deck, is_published: true });
  assert.equal((await decks.listPublishedDecks('magic')).length, 1);
  assert.equal((await decks.listPublishedDecks('pokemon')).length, 0);
  assert.equal(await decks.deleteDeck(created.id), true);
  assert.equal(await decks.deleteDeck('nope'), false);
});
