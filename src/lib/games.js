// The games with their own landing page. To add one, add an entry here: the page, the menu,
// the home page and the sitemap all read from this list.
//
// scene picks the drawings of its illustration, from components/CardScene/shapes.js.
// tcgCategoryIds are the TCGplayer categories (https://tcgcsv.com/tcgplayer/categories).

export const GAMES = [
  {
    slug: 'riftbound',
    name: 'Riftbound',
    fullName: 'Riftbound: League of Legends TCG',
    tcgCategoryIds: [89],
    background: { from: '#b5e3e0', to: '#dccbf6' },
    scene: {
      hat: 'crown',
      cards: [
        { motif: 'sword', color: 'sky' },
        { motif: 'shield', color: 'pink' },
        { motif: 'crystal', color: 'mint' }
      ]
    },
    tagline: 'Leyendas, campeones y runas del juego de cartas de League of Legends.',
    deck: [
      { amount: '40', label: 'cartas en el mazo principal, con tu campeón elegido' },
      { amount: '12', label: 'runas en su propio mazo' },
      { amount: '3', label: 'campos de batalla distintos' },
      { amount: '1', label: 'leyenda, que define tus dos dominios' }
    ],
    deckNote: 'Puedes llevar hasta 3 copias de la misma carta.',
    owner: 'Riot Games'
  },
  {
    slug: 'pokemon',
    name: 'Pokémon',
    fullName: 'Pokémon TCG',
    tcgCategoryIds: [3],
    background: { from: '#ffe08a', to: '#f8d9e8' },
    scene: {
      hat: 'cap',
      cards: [
        { motif: 'drop', color: 'sky' },
        { motif: 'flame', color: 'pink' },
        { motif: 'bolt', color: 'yellow' }
      ]
    },
    tagline: 'Cartas para jugar, completar tu colección o encontrar a tu Pokémon favorito.',
    deck: [
      { amount: '60', label: 'cartas exactas en el mazo' },
      { amount: '4', label: 'copias como máximo de cartas con el mismo nombre' },
      { amount: '1', label: 'Pokémon Básico como mínimo' }
    ],
    deckNote: 'La Energía Básica no tiene límite de copias.',
    owner: 'The Pokémon Company, Nintendo, Creatures ni GAME FREAK'
  },
  {
    slug: 'one-piece',
    name: 'One Piece',
    fullName: 'One Piece Card Game',
    tcgCategoryIds: [68],
    background: { from: '#a9d4f5', to: '#ffd3df' },
    scene: {
      hat: 'captain',
      cards: [
        { motif: 'anchor', color: 'sky' },
        { motif: 'compass', color: 'yellow' },
        { motif: 'ship', color: 'pink' }
      ]
    },
    tagline: 'Arma tu tripulación con líderes, personajes y eventos de One Piece.',
    deck: [
      { amount: '1', label: 'líder, que define los colores del mazo' },
      { amount: '50', label: 'cartas en el mazo principal' },
      { amount: '10', label: 'cartas DON!!' }
    ],
    deckNote: 'Puedes llevar hasta 4 copias de cartas con el mismo número.',
    owner: 'Bandai'
  },
  {
    slug: 'magic',
    name: 'Magic',
    fullName: 'Magic: The Gathering',
    tcgCategoryIds: [1],
    background: { from: '#cdb8f2', to: '#f8d9e8' },
    scene: {
      hat: 'wizard',
      cards: [
        { motif: 'moon', color: 'yellow' },
        { motif: 'potion', color: 'mint' },
        { motif: 'star', color: 'lilac' }
      ]
    },
    tagline: 'Desde tu próximo comandante hasta las cartas que le faltan a tu mazo.',
    deck: [
      { amount: '60', label: 'cartas como mínimo en Standard, Pioneer y Modern' },
      { amount: '4', label: 'copias como máximo de cada carta en esos formatos' },
      { amount: '100', label: 'cartas exactas en Commander, con tu comandante y sin repetir' }
    ],
    deckNote: 'Las tierras básicas no tienen límite de copias.',
    owner: 'Wizards of the Coast'
  }
];

export function getGameBySlug(slug) {
  return GAMES.find((game) => game.slug === slug) || null;
}

export function getGameHref(game) {
  return `/juegos/${game.slug}`;
}

/** The catalog, showing only this game. Extra filters use the names that /catalog reads. */
export function getGameCatalogHref(game, filters = {}) {
  const params = new URLSearchParams({ tcgCategoryId: game.tcgCategoryIds.join(','), ...filters });
  return `/catalog?${params}`;
}
