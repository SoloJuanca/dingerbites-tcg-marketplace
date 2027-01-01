// The games with their own landing page. To add one, add an entry here: the page, the menu,
// the home page and the sitemap all read from this list.
//
// tcgCategoryIds are the TCGplayer categories (https://tcgcsv.com/tcgplayer/categories).

export const GAMES = [
  {
    slug: 'riftbound',
    name: 'Riftbound',
    fullName: 'Riftbound: League of Legends TCG',
    tcgCategoryIds: [89],
    colors: { from: '#082f3a', to: '#0e7490' },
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
    colors: { from: '#172554', to: '#1d4ed8' },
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
    colors: { from: '#450a0a', to: '#b91c1c' },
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
    colors: { from: '#2e1065', to: '#7e22ce' },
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
