import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { STARTER_DECKS } from '../../../scripts/starter-decks.mjs';
import { query, getPool } from '../db/index.js';
import * as decks from '../db/decks.js';
import { buildDeckView } from '../decks/deckView.js';
import { parseDeck } from '../decks/parseDeck.js';
import { normalizeDeck } from '../decks/validateDeck.js';

before(async () => {
  await query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  execFileSync('node', ['scripts/migrate.mjs'], { env: process.env, stdio: 'pipe' });
});

after(() => getPool().end());

/** The groups of a deck as "key:place:cards". `types` has the TCGplayer attributes of some cards. */
function view(game, list, types) {
  const { cards } = parseDeck(list, game);
  const printings = cards.map(({ name }) => ({ cards: types[name] ? [{ name, tcg_product_id: 1, attributes: types[name] }] : [] }));
  const result = buildDeckView(game, cards, printings);
  return { ...result, shape: result.groups.map((group) => [group.key, group.place, group.count].join(':')) };
}

test('a deck is arranged by type, with its leading cards apart', () => {
  const vex = view('riftbound', STARTER_DECKS[0].list, {
    'Vex, Gloomist': { 'Card Type': 'Legend', Domain: 'Calm;Chaos' },
    'Steel Paws': { 'Card Type': 'Unit' },
    Defy: { 'Card Type': 'Signature Spell' },
    'Boots of Swiftness': { 'Card Type': 'Gear' }
  });
  assert.deepEqual(vex.shape, [
    'legend:zone:1', 'champion:zone:1', 'battlefield:zone:3', 'rune:zone:12',
    'unit:main:3', 'spell:main:3', 'gear:main:2', 'other:main:31', 'side:side:10'
  ]);
  assert.deepEqual(vex.colors, ['#166534', '#581c87']);
});

test('without titles, the type says where each card goes', () => {
  assert.deepEqual(view('one-piece', '1 OP01-001 Zoro\n4 OP01-016 Nami', {
    Zoro: { CardType: 'Leader', Color: 'Red' }, Nami: { CardType: 'Character' }
  }).shape, ['leader:zone:1', 'character:main:4']);
  assert.deepEqual(view('pokemon', '4 Ultra Ball\n1 Pikachu', {
    'Ultra Ball': { 'Card Type': 'Item' }, Pikachu: { 'Card Type': 'Lightning' }
  }).shape, ['pokemon:main:1', 'trainer:main:4']);
  assert.deepEqual(view('magic', 'Commander\n1 Krenko\n\nDeck\n1 Ornithopter\n9 Mountain\n1 Opt', {
    Ornithopter: { SubType: 'Artifact Creature — Thopter' }, Mountain: { SubType: 'Basic Land — Mountain' }
  }).shape, ['commander:zone:1', 'creature:main:1', 'land:main:9', 'other:main:1']);
  assert.deepEqual(view('riftbound', '6 Calm Rune', {}).shape, ['rune:zone:6']);
});

test('the starter decks are complete', () => {
  for (const deck of STARTER_DECKS) {
    const { cards, unread } = parseDeck(deck.list, 'riftbound');
    const count = (matches) => cards.filter(matches).reduce((sum, card) => sum + card.quantity, 0);
    assert.deepEqual(unread, []);
    assert.equal(count((card) => card.section === 'main' && (!card.zone || card.zone === 'champion')), 40, deck.slug);
    assert.equal(count((card) => card.zone === 'rune'), 12);
    assert.equal(count((card) => card.zone === 'battlefield'), 3);
  }
});

test('a list shows where it was played and the regular art of its leader', async () => {
  for (const [id, name, number] of [[1, 'Vex, Gloomist (Alternate Art)', '193a/219'], [2, 'Vex, Gloomist', '193/219']]) {
    await query(
      `INSERT INTO cards (tcg_product_id, tcg_category_id, name, slug, collector_number, image_url)
       VALUES ($1, 89, $2, $3, $4, $3)`,
      [id, name, `vex-${id}`, number]
    );
  }
  const seed = () => execFileSync('node', ['scripts/seed-decks.mjs'], { env: process.env }).toString();
  assert.match(seed(), /3 decks added/);
  assert.match(seed(), /0 decks added/);

  const [deck, ...others] = await decks.listPublishedDecks('riftbound');
  assert.equal(others.length, 0);
  assert.equal('list' in deck, false);
  assert.deepEqual([deck.event_on, deck.event_placing, deck.event_players, deck.cover], ['2026-11-22', 1, 37, 'vex-2']);
  const { groups } = await decks.getDeckView('riftbound', '1 Vex, Gloomist');
  assert.deepEqual([groups[0].cards[0].slug, groups[0].cards[0].image], ['vex-2', 'vex-2']);
});

test('the details of the tournament are optional and validated', async () => {
  const base = { game: 'magic', name: 'x', list: '1 Shock' };
  for (const bad of [{ event_on: '2026-02-30' }, { event_on: 'ayer' }, { event_placing: 0 }, { event_players: 1.5 }]) {
    assert.ok(normalizeDeck({ ...base, ...bad }).error, JSON.stringify(bad));
  }
  const { deck } = normalizeDeck({ ...base, event_on: '', event_placing: '', event_players: '37' });
  assert.deepEqual([deck.event_on, deck.event_placing, deck.event_players], [null, null, 37]);
  const saved = await decks.createDeck({ ...deck, event_on: '2026-12-01' }, null);
  assert.equal(saved.event_on, '2026-12-01');
  assert.equal((await decks.updateDeck(saved.id, { ...saved, event_placing: 2 })).event_placing, 2);
});
