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

/** Cleans what an admin sends. Returns { error } or { deck }. */
export function normalizeDeck(body) {
  const text = (value, max) => String(value ?? '').trim().slice(0, max);
  const deck = {
    game: body?.game,
    name: text(body?.name, 120),
    description: text(body?.description, 1000),
    source_url: text(body?.source_url, 500) || null,
    list: body?.list,
    is_published: body?.is_published === true
  };
  if (!deck.name) return { error: 'Escribe el nombre del deck' };
  if (deck.source_url && !/^https?:\/\/[^\s]+$/i.test(deck.source_url)) return { error: 'El enlace debe empezar con https://' };
  const error = getListError(deck.game, deck.list);
  return error ? { error } : { deck };
}
