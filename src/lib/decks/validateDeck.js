import { getDeckGame } from './games';
import { MAX_DECK_LINES, MAX_LIST_LENGTH, parseDeck } from './parseDeck';

/** Returns the reason a list cannot be read, or null. */
export function getListError(game, list) {
  if (!getDeckGame(game)) return 'Elige el juego de tu deck';
  if (typeof list !== 'string' || !list.trim()) return 'Pega la lista de tu deck';
  if (list.length > MAX_LIST_LENGTH) return 'La lista es demasiado larga';
  const { cards } = parseDeck(list, game);
  if (cards.length === 0) return 'No encontramos cartas en la lista. Cada línea debe llevar cantidad y carta, como "4 Nombre".';
  if (cards.length > MAX_DECK_LINES) return `La lista tiene más de ${MAX_DECK_LINES} cartas distintas`;
  return null;
}

/** A whole number above zero, null when empty, or undefined when it is not valid. */
function toCount(value) {
  if (value === undefined || value === null || value === '') return null;
  const count = Number(value);
  return Number.isInteger(count) && count > 0 && count < 1000000 ? count : undefined;
}

function isDate(value) {
  const date = new Date(`${value}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

/** Cleans what an admin sends. Returns { error } or { deck }. */
export function normalizeDeck(body) {
  const text = (value, max) => String(value ?? '').trim().slice(0, max);
  const deck = {
    game: body?.game,
    name: text(body?.name, 120),
    description: text(body?.description, 1000),
    source_url: text(body?.source_url, 500) || null,
    list: body?.list,
    is_published: body?.is_published === true,
    format: text(body?.format, 60),
    player_name: text(body?.player_name, 120),
    event_name: text(body?.event_name, 160),
    event_place: text(body?.event_place, 160),
    event_on: text(body?.event_on, 20) || null,
    event_players: toCount(body?.event_players),
    event_placing: toCount(body?.event_placing)
  };
  if (!deck.name) return { error: 'Escribe el nombre del deck' };
  if (deck.source_url && !/^https?:\/\/[^\s]+$/i.test(deck.source_url)) return { error: 'El enlace debe empezar con https://' };
  if (deck.event_on && !isDate(deck.event_on)) return { error: 'La fecha no es válida' };
  if (deck.event_players === undefined) return { error: 'El número de jugadores no es válido' };
  if (deck.event_placing === undefined) return { error: 'El lugar obtenido no es válido' };
  const error = getListError(deck.game, deck.list);
  return error ? { error } : { deck };
}
