import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { query, getPool } from '../db/index.js';
import * as decks from '../db/decks.js';
import { fetchTournamentDecks, readPlayerDeck } from '../decks/topdeck.js';

const realFetch = globalThis.fetch;
let calls;

/** Answers like TopDeck.gg, with the shapes of its documentation. */
function serve(events, standings, status = 200) {
  calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, body: options.body && JSON.parse(options.body), key: options.headers.Authorization });
    const data = url.endsWith('/standings') ? standings[url.split('/').at(-2)] : events;
    return new Response(JSON.stringify(data), { status });
  };
}

const LIST = '~~Legend~~\n1 Jinx, Loose Cannon\n~~Mainboard~~\n39 Jinx, Demolitionist\n~~Sideboard~~\n2 Defy';
const EVENT = {
  TID: 'riftcup', tournamentName: 'Rift Cup', format: 'Constructed', startDate: Date.UTC(2026, 11, 20, 1) / 1000,
  eventData: { city: 'Monterrey', state: 'Nuevo León', country: 'Mexico', lng: -100.3, address: 'Calle 1' },
  standings: Array.from({ length: 20 }, () => ({ decklist: LIST }))
};

before(async () => {
  process.env.TOPDECK_API_KEY = 'test-key';
  await query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  execFileSync('node', ['scripts/migrate.mjs'], { env: process.env, stdio: 'pipe' });
});

after(() => {
  globalThis.fetch = realFetch;
  return getPool().end();
});

test('a player deck is read from its text or, when it is a link, from its cards', () => {
  assert.equal(readPlayerDeck({ decklist: LIST }, 'riftbound').lead, 'Jinx, Loose Cannon');
  const deckObj = { Commanders: { 'Tymna the Weaver': { id: 'x', count: 1 }, 'Kraum, Ludevic\'s Opus': { count: 1 } }, Mainboard: { Plains: { count: 98 } }, metadata: { game: 'mtg' } };
  const magic = readPlayerDeck({ decklist: 'https://moxfield.com/decks/abc', deckObj }, 'magic');
  assert.equal(magic.lead, "Tymna the Weaver / Kraum, Ludevic's Opus");
  assert.match(magic.list, /^98 Plains$/m);
  assert.equal(readPlayerDeck({ decklist: 'https://moxfield.com/decks/abc' }, 'magic').problem, 'solo trae un enlace');
  assert.equal(readPlayerDeck({ decklist: '4 Plains' }, 'magic').problem, '4 cartas');
  assert.equal(readPlayerDeck({ decklist: `${LIST}\n~~Extras~~` }, 'riftbound').problem, 'Extras');
});

test('the best places are saved once, with the data of the tournament', async () => {
  serve([EVENT, { TID: 'hidden', standings: [{ decklist: null }] }], {
    riftcup: [
      { standing: 1, id: 'p1', name: 'Ana', leader: 'Jinx, Loose Cannon', decklist: LIST },
      { standing: 2, id: 'p2', name: 'Deleted User', decklist: LIST },
      { standing: 3, id: 'p3', name: 'Leo', decklist: null },
      { standing: 4, id: 'p4', name: 'Eva', decklist: '4 Defy' },
      { standing: 5, id: 'p5', name: 'Luz', decklist: LIST }
    ]
  });
  const found = await fetchTournamentDecks('riftbound');
  assert.deepEqual([found.events, found.decks.length, found.problems], [1, 2, ['4 cartas']]);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].key, 'test-key');
  assert.deepEqual([calls[0].body.game, calls[0].body.format], ['Riftbound', 'Constructed']);
  assert.equal(found.decks[1].player_name, '');

  assert.equal(await decks.importDecks(found.decks, null), 2);
  const [first] = (await decks.listPublishedDecks('riftbound')).filter((deck) => deck.event_placing === 1);
  assert.deepEqual(
    [first.name, first.player_name, first.event_name, first.event_place, first.event_on, first.event_players, first.source_url],
    ['Jinx, Loose Cannon', 'Ana', 'Rift Cup', 'Monterrey, Nuevo León, Mexico', '2026-12-19', 20, 'https://topdeck.gg/event/riftcup']
  );

  await query('UPDATE decks SET is_published = false WHERE slug = $1', [first.slug]);
  assert.equal(await decks.importDecks([{ ...found.decks[0], name: 'Otro nombre' }, found.decks[1]], null), 0);
  assert.equal((await decks.listPublishedDecks('riftbound')).length, 1);
});

test('the admin is told why TopDeck.gg did not answer', async () => {
  serve({}, {}, 429);
  await assert.rejects(fetchTournamentDecks('magic'), /Espera un minuto/);
  serve({}, {}, 401);
  await assert.rejects(fetchTournamentDecks('pokemon'), /rechazó la clave/);
  delete process.env.TOPDECK_API_KEY;
  await assert.rejects(fetchTournamentDecks('pokemon'), /Falta la variable/);
});
