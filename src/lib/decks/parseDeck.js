export const MAX_LIST_LENGTH = 20000;
export const MAX_DECK_LINES = 300;

// Section titles of the usual deck builders, in English and Spanish.
const SECTIONS = {
  main: [
    'deck', 'main', 'maindeck', 'mainboard', 'mazo', 'commander', 'commanders', 'comandante', 'companion', 'legend', 'leyenda',
    'champion', 'chosenchampion', 'campeon', 'battlefield', 'battlefields', 'rune', 'runes', 'runas', 'units',
    'unit', 'spells', 'spell', 'gear', 'leader', 'lider', 'character', 'characters', 'event', 'events', 'stage',
    'stages', 'creatures', 'lands', 'instants', 'sorceries', 'artifacts', 'enchantments', 'planeswalkers'
  ],
  pokemon: ['pokemon'],
  trainer: ['trainer', 'trainers', 'trainercards', 'entrenador', 'cartasdeentrenador'],
  energy: ['energy', 'energies', 'energycards', 'energia', 'energias', 'cartasdeenergia'],
  side: ['sideboard', 'sidedeck', 'side', 'banquillo'],
  // Cards the player is still thinking about are not part of the deck.
  skip: ['maybeboard', 'considering', 'tokens']
};
const SECTION_BY_TITLE = new Map(
  Object.entries(SECTIONS).flatMap(([section, titles]) => titles.map((title) => [title, section]))
);

// Cards that builders show apart from the main deck.
const ZONE_BY_TITLE = new Map(Object.entries({
  legend: ['legend', 'leyenda'],
  champion: ['champion', 'chosenchampion', 'campeon'],
  battlefield: ['battlefield', 'battlefields'],
  rune: ['rune', 'runes', 'runas'],
  leader: ['leader', 'lider'],
  commander: ['commander', 'commanders', 'comandante']
}).flatMap(([zone, titles]) => titles.map((title) => [title, zone])));

const ENERGY_SYMBOLS = {
  G: 'Grass', R: 'Fire', W: 'Water', L: 'Lightning', P: 'Psychic', F: 'Fighting', D: 'Darkness', M: 'Metal', Y: 'Fairy'
};
// "Mewtwo GX 72" has no set: these are part of the name.
const NOT_A_SET = new Set(['GX', 'EX', 'VMAX', 'VSTAR']);

const ONE_PIECE_CODE = /\b((?:[A-Z]{2,3}\d{2}|P)-\d{3})(?:_[A-Z]?\d+)?\b/i;
const RIFTBOUND_CODE = /\b([A-Z]{3})-(\d{3}[a-z]?)(?:\/\d+)?(?:-\d)?\b/i;

/** { section, zone } when the line is a title, or null. */
function readTitle(line) {
  if (/^\s*\d/.test(line)) return null;
  const title = line
    .replace(/^(\/\/|#)+/, '')
    .replace(/[:\s]*[([]?\d*[)\]]?\s*:?\s*$/, '')
    .normalize('NFD')
    .replace(/[^a-zA-Z]/g, '')
    .toLowerCase();
  const section = SECTION_BY_TITLE.get(title);
  return section ? { section, zone: ZONE_BY_TITLE.get(title) || null } : null;
}

const withoutBrackets = (name) => name.replace(/\s*[([][^)\]]*[)\]]/g, '').trim();

/** Splits what follows the quantity into name, set and number, as each game writes them. */
const READERS = {
  riftbound(text) {
    const code = text.match(RIFTBOUND_CODE);
    return {
      name: withoutBrackets(text.replace(RIFTBOUND_CODE, '')),
      set: code ? code[1].toUpperCase() : null,
      number: code ? code[2] : null
    };
  },

  'one-piece'(text) {
    const code = text.match(ONE_PIECE_CODE);
    return {
      name: withoutBrackets(text.replace(ONE_PIECE_CODE, '')).replace(/^[-\s]+|[-\s]+$/g, ''),
      set: null,
      number: code ? code[1].toUpperCase() : null
    };
  },

  pokemon(text) {
    const clean = text
      .replace(/\s+PH$/, '')
      .replace(/\{([GRWLPFDMY])\}/, (_match, symbol) => ENERGY_SYMBOLS[symbol]);
    const tail = clean.match(/^(.*?)\s+\(?([A-Z][A-Z0-9]{1,4}(?:-[A-Z]{2,4})?)[\s-]([A-Z]{0,4}\d+[a-z]?)\)?$/);
    if (tail && !NOT_A_SET.has(tail[2])) {
      // Live writes promos as "PR-SV 45"; the catalog names that set "SVP".
      const promo = tail[2].match(/^PR-([A-Z]+)$/);
      return { name: tail[1], set: promo ? `${promo[1]}P` : tail[2], number: tail[3] };
    }
    return { name: withoutBrackets(clean), set: null, number: null };
  },

  magic(text) {
    const clean = text.replace(/\s+(\*[A-Z]+\*|\^[^^]*\^|#\S+)/g, '').replace(/\s+\[[^\]]*[^A-Z0-9\]][^\]]*\]/g, '').trim();
    const tail = clean.match(/^(.*?)\s+[([]([A-Za-z0-9]{2,6})[)\]](?:\s+(\S+))?$/);
    if (tail) return { name: tail[1], set: tail[2].toUpperCase(), number: tail[3] || null };
    return { name: withoutBrackets(clean), set: null, number: null };
  }
};

/** Tabletop Simulator and some builders give only codes, one per copy, all in one line. */
function readCodeList(line, game) {
  if (game !== 'riftbound' && game !== 'one-piece') return null;
  const codes = line.split(/[\s,;"'[\]]+/).filter(Boolean);
  const pattern = game === 'riftbound' ? RIFTBOUND_CODE : ONE_PIECE_CODE;
  const isCode = (text) => text.replace(pattern, '') === '';
  return codes.length > 0 && codes.every(isCode) ? codes : null;
}

function readQuantity(line) {
  const before = line.match(/^(\d{1,3})(?:[x×]\s*|\s+[x×]\s+|\s+)(.+)$/i);
  if (before) return { quantity: Number(before[1]), text: before[2].trim() };
  const after = line.match(/^(.+?)\s+[x×](\d{1,3})$/i);
  return after ? { quantity: Number(after[2]), text: after[1].trim() } : null;
}

/**
 * Reads a deck list. Repeated cards are added up.
 * @returns {{ cards: { name, set, number, quantity, section, zone }[], unread: string[] }}
 * `unread` are the lines that look like neither a card nor a title, so the buyer can fix them.
 */
export function parseDeck(list, game) {
  const readCard = READERS[game];
  if (!readCard) throw new Error(`Unknown deck game: ${game}`);

  const cards = new Map();
  const unread = [];
  let current = { section: 'main', zone: null };

  function add(text, quantity, { section, zone }) {
    const card = readCard(text);
    if (quantity < 1 || (!card.name && !card.number)) return false;
    const id = [section, zone, card.name.toLowerCase(), card.set, card.number].join('|');
    const known = cards.get(id);
    if (known) known.quantity += quantity;
    else cards.set(id, { ...card, quantity, section, zone });
    return true;
  }

  const lines = String(list || '').replace(/[\uFEFF\u200B]/g, '').replace(/[\u00A0\t]/g, ' ').split(/\r?\n/);
  for (const rawLine of lines) {
    let line = rawLine.trim().replace(/^[-•*]\s+/, '');
    if (!line) continue;

    const title = readTitle(line);
    if (title) {
      current = title;
      continue;
    }
    if (current.section === 'skip' || /^(\/\/|#)/.test(line) || /^(about$|name\s|total cards|total de cartas)/i.test(line)) continue;

    let place = current;
    if (/^SB:\s*/i.test(line)) {
      line = line.replace(/^SB:\s*/i, '');
      place = { section: 'side', zone: null };
    }

    const counted = readQuantity(line);
    const codes = counted ? null : readCodeList(line, game);
    if (codes) codes.forEach((code) => add(code, 1, place));
    else if (!counted || !add(counted.text, counted.quantity, place)) unread.push(line);
  }

  return { cards: [...cards.values()], unread };
}
