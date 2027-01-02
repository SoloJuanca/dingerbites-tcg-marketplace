// Turns what TCGplayer says about a card into what we show, for each game.
// Field names were checked in https://tcgcsv.com/tcgplayer/<game>/<set>/products.

const MAGIC = 1;
const POKEMON = 3;
const ONE_PIECE = 68;
const RIFTBOUND = 89;

const RARITIES = [
  { key: 'common', label: 'Común', tier: 1, values: ['C', 'Common'] },
  { key: 'uncommon', label: 'Poco común', tier: 2, values: ['U', 'UC', 'Uncommon'] },
  { key: 'rare', label: 'Rara', tier: 3, values: ['R', 'Rare'] },
  { key: 'super-rare', label: 'Súper rara', tier: 4, values: ['SR', 'Super Rare'] },
  { key: 'epic', label: 'Épica', tier: 4, values: ['Epic'] },
  { key: 'mythic', label: 'Mítica', tier: 4, values: ['M', 'Mythic', 'Mythic Rare'] },
  { key: 'secret-rare', label: 'Secreta', tier: 4, values: ['SEC', 'Secret Rare'] },
  { key: 'leader', label: 'Líder', tier: 3, values: ['Leader'] },
  { key: 'promo', label: 'Promocional', tier: 3, values: ['P', 'PR', 'Promo'] },
  { key: 'token', label: 'Ficha', tier: 1, values: ['T', 'Token'] }
];
// "L" is a leader in One Piece and a basic land in Magic.
const LAND = { key: 'land', label: 'Tierra básica', tier: 1 };
const byKey = (key) => RARITIES.find((item) => item.key === key);

/** { key, label, tier } of a rarity, or null. One we do not know keeps TCGplayer's own name. */
export function getRarity(rarity, categoryId) {
  if (!rarity || rarity === 'None') return null;
  if (rarity === 'L') return categoryId === MAGIC ? LAND : byKey('leader');
  return RARITIES.find((item) => item.values.includes(rarity)) || { key: rarity, label: rarity, tier: 4 };
}

/** Options for the rarity filter, from the { name, tcg_category_id } that have stock. */
export function getRarityOptions(rows) {
  const options = new Map();
  for (const row of rows) {
    const rarity = getRarity(row.name, row.tcg_category_id);
    // A comma separates the values of a filter in the URL.
    if (rarity && !rarity.key.includes(',')) options.set(rarity.key, rarity);
  }
  return [...options.values()]
    .sort((a, b) => a.tier - b.tier || a.label.localeCompare(b.label))
    .map((rarity) => ({ value: rarity.key, label: rarity.label }));
}

/** What to look for in cards.rarity: values for any game, and "L" only in the game it belongs to. */
export function getRarityValues(keys) {
  return {
    values: keys.flatMap((key) => byKey(key)?.values || [key]),
    letterLGames: [keys.includes('leader') && ONE_PIECE, keys.includes('land') && MAGIC].filter(Boolean)
  };
}

const POKEMON_TYPES = {
  Grass: 'Planta', Fire: 'Fuego', Water: 'Agua', Lightning: 'Rayo', Psychic: 'Psíquico', Fighting: 'Lucha',
  Darkness: 'Oscuridad', Metal: 'Metal', Fairy: 'Hada', Dragon: 'Dragón', Colorless: 'Incoloro',
  Supporter: 'Partidario', Item: 'Objeto', Stadium: 'Estadio', Tool: 'Herramienta', Trainer: 'Entrenador',
  Energy: 'Energía'
};
const POKEMON_LETTERS = {
  G: 'Planta', R: 'Fuego', W: 'Agua', L: 'Rayo', P: 'Psíquico', F: 'Lucha', D: 'Oscuridad', M: 'Metal',
  Y: 'Hada', N: 'Dragón', C: 'Incoloro'
};
const POKEMON_STAGES = { Basic: 'Básico', 'Stage 1': 'Fase 1', 'Stage 2': 'Fase 2' };
const COLORS = {
  Red: 'Rojo', Green: 'Verde', Blue: 'Azul', Purple: 'Morado', Black: 'Negro', Yellow: 'Amarillo', White: 'Blanco'
};
const ONE_PIECE_TYPES = { Leader: 'Líder', Character: 'Personaje', Event: 'Evento', Stage: 'Escenario' };
const ONE_PIECE_ATTRIBUTES = {
  Slash: 'Corte', Strike: 'Golpe', Ranged: 'Distancia', Special: 'Especial', Wisdom: 'Sabiduría'
};
const RIFTBOUND_TYPES = {
  Unit: 'Unidad', 'Champion Unit': 'Unidad campeona', Spell: 'Hechizo', Gear: 'Equipo', Rune: 'Runa',
  Legend: 'Leyenda', Battlefield: 'Campo de batalla'
};
const RIFTBOUND_DOMAINS = {
  Fury: 'Furia', Calm: 'Calma', Mind: 'Mente', Body: 'Cuerpo', Chaos: 'Caos', Order: 'Orden'
};

/** Several values come as "Red;Green". */
const list = (words = {}) => (value) => value.split(';').map((item) => words[item.trim()] || item.trim()).join(', ');
/** "Lx2" and "F-30": the letter is an energy type. */
const energyChange = (value) => {
  const [, letter, sign, amount] = value.match(/^([A-Z])\s*([x×+-])\s*(\d+)$/) || [];
  if (!POKEMON_LETTERS[letter]) return value;
  return `${POKEMON_LETTERS[letter]} ${{ x: '×', '-': '−' }[sign] || sign}${amount}`;
};

// field: [label, how to show the value]
const GAME_FIELDS = {
  [MAGIC]: {
    facts: { SubType: ['Tipo'], P: ['Fuerza'], T: ['Resistencia'] },
    texts: { OracleText: 'Texto de la carta' }
  },
  [POKEMON]: {
    facts: {
      'Card Type': ['Tipo', list(POKEMON_TYPES)], HP: ['PS'], Stage: ['Fase', list(POKEMON_STAGES)],
      Weakness: ['Debilidad', energyChange], Resistance: ['Resistencia', energyChange], RetreatCost: ['Costo de retirada']
    },
    texts: {
      CardText: 'Texto de la carta', 'Attack 1': 'Ataque 1', 'Attack 2': 'Ataque 2', 'Attack 3': 'Ataque 3', 'Attack 4': 'Ataque 4'
    }
  },
  [ONE_PIECE]: {
    facts: {
      CardType: ['Tipo', list(ONE_PIECE_TYPES)], Color: ['Color', list(COLORS)], Cost: ['Costo'], Life: ['Vida'],
      Power: ['Poder'], Counterplus: ['Counter', (value) => `+${value.replace(/^\+/, '')}`],
      Attribute: ['Atributo', list(ONE_PIECE_ATTRIBUTES)], Subtypes: ['Afiliación', list()]
    },
    texts: { Description: 'Texto de la carta' }
  },
  [RIFTBOUND]: {
    facts: {
      'Card Type': ['Tipo', list(RIFTBOUND_TYPES)], Domain: ['Dominio', list(RIFTBOUND_DOMAINS)],
      'Energy Cost': ['Costo de energía'], 'Power Cost': ['Costo de poder'], Might: ['Fuerza'], Tag: ['Etiquetas', list()]
    },
    texts: { Description: 'Texto de la carta' }
  }
};

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** TCGplayer writes the rules in HTML. We show plain text with its line breaks. */
export function htmlToText(html) {
  return html
    .replace(/\r?\n/g, ' ')
    .replace(/<br\s*\/?>|<\/p>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&#(\d+);/g, (match, code) => (code <= 0x10ffff ? String.fromCodePoint(code) : match))
    .replace(/&(\w+);/g, (match, name) => ENTITIES[name] || match)
    .split('\n').map((line) => line.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
}

/** { facts: [{ label, value }], texts: [{ label, value }] } to show on the page of a card. */
export function getCardDetails(card) {
  const attributes = card.attributes || {};
  const fields = GAME_FIELDS[card.tcg_category_id] || { facts: {}, texts: { Description: 'Descripción' } };
  const has = (name) => attributes[name] && attributes[name] !== 'None';
  return {
    facts: Object.entries(fields.facts).filter(([name]) => has(name)).map(([name, [label, format]]) => ({
      label, value: format ? format(attributes[name]) : attributes[name]
    })),
    texts: Object.entries(fields.texts).filter(([name]) => has(name)).map(([name, label]) => ({
      label, value: htmlToText(attributes[name])
    }))
  };
}

// Columns of their own, or nothing a buyer needs.
const SKIPPED = new Set(['Number', 'Rarity', 'UPC', 'FlavorText', 'Flavor Text']);

/** The attributes to save, from the extendedData of a TCGplayer product. */
export function readAttributes(extendedData = []) {
  const entries = (extendedData || [])
    .filter((item) => item.name && !SKIPPED.has(item.name) && String(item.value ?? '').trim())
    .map((item) => [item.name, String(item.value).trim()]);
  return entries.length > 0 ? Object.fromEntries(entries) : null;
}
