import { createHash } from 'node:crypto';
import { parseDeck } from './parseDeck';
import { normalizeDeck } from './validateDeck';

// API: https://topdeck.gg/docs/tournaments-v2. Its terms (https://topdeck.gg/developer-terms) ask for a
// visible credit with a link where users see the data: see TopDeckCredit.
const API = 'https://topdeck.gg/api/v2';

/** What to ask for in each game. TopDeck allows 5 searches per minute, one per format. */
const SEARCHES = {
  riftbound: { game: 'Riftbound', formats: ['Constructed'] },
  pokemon: { game: 'Pokemon', formats: ['Standard'] },
  'one-piece': { game: 'One Piece', formats: [''] },
  magic: { game: 'Magic: The Gathering', formats: ['Standard', 'Modern', 'EDH'] }
};
const DAYS = 30;
const MIN_PLAYERS = 16;
const MAX_EVENTS = 9;
const BEST_PLACES = 4;
const MIN_CARDS = 40; // the smallest complete deck of these games

/** An error whose message can be shown to the admin. */
export class TopDeckError extends Error {}

async function call(path, options) {
  const key = process.env.TOPDECK_API_KEY;
  if (!key) throw new TopDeckError('Falta la variable TOPDECK_API_KEY');
  let response;
  try {
    response = await fetch(`${API}${path}`, {
      ...options,
      headers: { Authorization: key, 'Content-Type': 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(25000)
    });
  } catch {
    throw new TopDeckError('TopDeck.gg no respondió. Intenta de nuevo en unos minutos.');
  }
  if (response.status === 401 || response.status === 403) throw new TopDeckError('TopDeck.gg rechazó la clave TOPDECK_API_KEY');
  if (response.status === 429) throw new TopDeckError('TopDeck.gg limita las consultas. Espera un minuto e intenta de nuevo.');
  if (!response.ok) throw new TopDeckError(`TopDeck.gg respondió con el error ${response.status}`);
  return response.json();
}

const hasDeck = (player) => Boolean(player.decklist || player.deckObj);

/** The largest recent tournaments whose lists are public, shared out between the formats. */
async function findEvents({ game, formats }) {
  const found = await Promise.all(formats.map((format) => call('/tournaments', {
    method: 'POST',
    body: JSON.stringify({ game, format, last: DAYS, participantMin: MIN_PLAYERS, columns: ['decklist'] })
  })));
  return found.flatMap((events) => events
    .filter((event) => !event.isTeamEvent && event.standings?.some(hasDeck))
    .sort((a, b) => b.standings.length - a.standings.length)
    .slice(0, Math.floor(MAX_EVENTS / formats.length)));
}

/** The structured deck as text: { Mainboard: { "Card": { count: 4 } } }. */
function writeSections(deckObj) {
  return Object.entries(deckObj || {}).flatMap(([title, cards]) => {
    if (!cards || typeof cards !== 'object') return [];
    const lines = Object.entries(cards)
      .map(([name, card]) => [Number(card?.count ?? card), name])
      .filter(([count]) => count > 0)
      .map(([count, name]) => `${count} ${name}`);
    return lines.length > 0 ? [title, ...lines, ''] : [];
  }).join('\n').trim();
}

/** Returns { list, lead } or { problem } with what could not be read. */
export function readPlayerDeck(player, game) {
  // Titles come as "~~Mainboard~~". Some lists are only a link to another site.
  const text = String(player.decklist || '').replace(/\\n/g, '\n').replace(/~~/g, '').trim();
  let problem = null;
  for (const list of [/^https?:\/\/\S+$/.test(text) ? '' : text, writeSections(player.deckObj)]) {
    if (!list) continue;
    const { cards, unread } = parseDeck(list, game);
    const total = cards.reduce((sum, card) => sum + card.quantity, 0);
    if (unread.length === 0 && total >= MIN_CARDS) {
      return { list, lead: cards.filter((card) => ['legend', 'leader', 'commander'].includes(card.zone)).map((card) => card.name).join(' / ') };
    }
    problem ||= unread[0] || `${total} cartas`;
  }
  return { problem: problem || 'solo trae un enlace' };
}

/** The day at the place of the tournament: in UTC an evening in America is already the next day. */
function getEventDay(startDate, lng) {
  if (!startDate) return null;
  const hours = Number.isFinite(lng) ? Math.round(lng / 15) : -6;
  return new Date((startDate + hours * 3600) * 1000).toISOString().slice(0, 10);
}

/**
 * The decks of the best places of recent tournaments, ready to be saved.
 * `key` identifies a deck, so that it is saved only once.
 */
export async function fetchTournamentDecks(game) {
  const events = await findEvents(SEARCHES[game]);
  const standings = await Promise.all(events.map((event) => call(`/tournaments/${encodeURIComponent(event.TID)}/standings`)));

  const decks = [];
  const problems = [];
  events.forEach((event, i) => {
    const place = event.eventData || {};
    for (const player of standings[i]) {
      if (!(player.standing >= 1 && player.standing <= BEST_PLACES) || !hasDeck(player)) continue;
      const { list, lead, problem } = readPlayerDeck(player, game);
      if (problem) {
        problems.push(problem);
        continue;
      }
      // TopDeck asks to forget the players who delete their account.
      const playerName = player.name === 'Deleted User' ? '' : player.name;
      const { deck, error } = normalizeDeck({
        game,
        list,
        name: player.leader || lead || player.archetype || (playerName ? `Deck de ${playerName}` : `Deck de ${event.tournamentName}`),
        source_url: `https://topdeck.gg/${event.eventData ? 'event' : 'bracket'}/${encodeURIComponent(event.TID)}`,
        is_published: true,
        format: event.format,
        player_name: playerName,
        event_name: event.tournamentName,
        event_place: [place.city, place.state, place.country].filter(Boolean).join(', '),
        event_on: getEventDay(event.startDate, place.lng),
        event_players: event.standings.length,
        event_placing: player.standing
      });
      if (error) problems.push(error);
      else decks.push({ ...deck, key: createHash('sha256').update(`${event.TID}:${player.id || player.standing}`).digest('hex').slice(0, 12) });
    }
  });
  return { events: events.length, decks, problems };
}
