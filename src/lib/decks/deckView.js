// Arranges a deck as builders do: the leading cards apart, and the main deck by type.

// key: [label, icon of Material Symbols]
const GROUPS = {
  legend: ['Leyenda', 'crown'],
  champion: ['Campeón', 'military_tech'],
  battlefield: ['Campos de batalla', 'landscape'],
  rune: ['Runas', 'hexagon'],
  leader: ['Líder', 'crown'],
  commander: ['Comandante', 'crown'],
  unit: ['Unidades', 'groups'],
  spell: ['Hechizos', 'bolt'],
  gear: ['Equipo', 'construction'],
  pokemon: ['Pokémon', 'pets'],
  trainer: ['Entrenadores', 'person'],
  energy: ['Energías', 'bolt'],
  character: ['Personajes', 'groups'],
  event: ['Eventos', 'bolt'],
  stage: ['Escenarios', 'landscape'],
  creature: ['Criaturas', 'pets'],
  planeswalker: ['Planeswalkers', 'person'],
  instant: ['Instantáneos', 'bolt'],
  sorcery: ['Conjuros', 'auto_awesome'],
  artifact: ['Artefactos', 'construction'],
  enchantment: ['Encantamientos', 'auto_fix_high'],
  battle: ['Batallas', 'swords'],
  land: ['Tierras', 'landscape'],
  other: ['Cartas', 'style'],
  side: ['Sideboard', 'swap_horiz']
};
const ORDER = Object.keys(GROUPS);
/** Shown apart from the main deck. */
const ZONES = new Set(['legend', 'champion', 'battlefield', 'rune', 'leader', 'commander']);

// A card with two types belongs to the first one here: an artifact creature is a creature.
const MAGIC_TYPES = ['Land', 'Creature', 'Planeswalker', 'Battle', 'Instant', 'Sorcery', 'Artifact', 'Enchantment'];
const POKEMON_TRAINERS = /Supporter|Item|Stadium|Tool|Trainer/;

/** Reads the type that TCGplayer gives to the card. */
const TYPE_READERS = {
  riftbound: ({ 'Card Type': type = '' }) =>
    [['legend', 'Legend'], ['battlefield', 'Battlefield'], ['rune', 'Rune'], ['unit', 'Unit'], ['spell', 'Spell'], ['gear', 'Gear']]
      .find(([, word]) => type.includes(word))?.[0],
  'one-piece': ({ CardType: type = '' }) =>
    ['leader', 'character', 'event', 'stage'].find((key) => type.toLowerCase().includes(key)),
  pokemon({ 'Card Type': type }) {
    if (!type) return undefined;
    if (POKEMON_TRAINERS.test(type)) return 'trainer';
    return /Energy/.test(type) ? 'energy' : 'pokemon';
  },
  magic: ({ SubType: type = '' }) =>
    MAGIC_TYPES.find((word) => type.split('//')[0].includes(word))?.toLowerCase()
};

const COLORS = {
  Fury: '#7f1d1d', Calm: '#166534', Mind: '#1e3a8a', Body: '#9a3412', Chaos: '#581c87', Order: '#854d0e',
  Red: '#7f1d1d', Green: '#166534', Blue: '#1e3a8a', Purple: '#581c87', Black: '#1f2937', Yellow: '#854d0e'
};
const DEFAULT_COLORS = ['#4c1d95', '#2e1065'];

/** The printing that stands for a line: the one its code names or, without a code, the regular art. */
export function pickCover(line, cards) {
  const isNamed = (card) => Boolean(line.number && line.set && card.is_code);
  const isVariant = (card) => /[([]/.test(card.name) && !/\(\d+\)$/.test(card.name);
  return [...cards].sort((a, b) =>
    isNamed(b) - isNamed(a) || Boolean(b.image_url) - Boolean(a.image_url) ||
    isVariant(a) - isVariant(b) || a.tcg_product_id - b.tcg_product_id
  )[0] || null;
}

function getGroup(game, line, card) {
  if (line.section === 'side') return 'side';
  if (line.zone) return line.zone;
  if (['pokemon', 'trainer', 'energy'].includes(line.section)) return line.section;
  return TYPE_READERS[game](card?.attributes || {}) || (game === 'riftbound' && /\brune$/i.test(line.name) ? 'rune' : 'other');
}

/**
 * @param {string} game
 * @param {object[]} lines from parseDeck
 * @param {{ cards: object[] }[]} printings of each line
 */
export function buildDeckView(game, lines, printings) {
  const groups = new Map();
  let newestSet = null;
  lines.forEach((line, i) => {
    const card = pickCover(line, printings[i].cards);
    const key = getGroup(game, line, card);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({
      name: line.name || card?.name || line.number,
      quantity: line.quantity,
      slug: card?.slug || null,
      image: card?.image_url || null,
      attributes: card?.attributes || {}
    });
    // The first set that printed the card says since when the deck can exist.
    const first = printings[i].cards.filter((item) => item.set_date).sort((a, b) => (a.set_date < b.set_date ? -1 : 1))[0];
    if (first && (!newestSet || first.set_date > newestSet.date)) newestSet = { name: first.tcg_group_name, date: first.set_date };
  });

  const lead = (groups.get('legend') || groups.get('leader') || [])[0];
  const runes = groups.get('rune') || [];
  const identities = (lead?.attributes.Domain || lead?.attributes.Color || runes.map((rune) => rune.name.split(' ')[0]).join(';'))
    .split(';').map((name) => name.trim()).filter((name) => COLORS[name]);
  const colors = [...new Set(identities)].map((name) => COLORS[name]);

  return {
    groups: [...groups]
      .sort(([a], [b]) => ORDER.indexOf(a) - ORDER.indexOf(b))
      .map(([key, cards]) => ({
        key,
        label: GROUPS[key][0],
        icon: GROUPS[key][1],
        place: key === 'side' ? 'side' : ZONES.has(key) ? 'zone' : 'main',
        count: cards.reduce((sum, card) => sum + card.quantity, 0),
        cards: cards.map(({ attributes, ...card }) => card)
      })),
    // The rune of each domain carries its symbol.
    domains: runes.map((rune) => ({ name: rune.name, image: rune.image })),
    colors: colors.length === 0 ? DEFAULT_COLORS : colors.length === 1 ? [colors[0], DEFAULT_COLORS[1]] : colors.slice(0, 2),
    newestSet
  };
}
