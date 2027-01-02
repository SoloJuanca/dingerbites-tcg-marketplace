/** Games whose deck lists can be read. categoryId is the one TCGplayer uses. */
export const DECK_GAMES = [
  {
    slug: 'riftbound',
    name: 'Riftbound',
    categoryId: 89,
    source: 'Piltover Archive',
    example: 'Legend:\n1 Jinx, Loose Cannon\n\nMainDeck:\n3 Jinx, Demolitionist\n\nRunes:\n7 Fury Rune'
  },
  {
    slug: 'pokemon',
    name: 'Pokémon',
    categoryId: 3,
    source: 'Pokémon TCG Live o Limitless',
    example: 'Pokémon: 4\n4 Charmander OBF 26\n\nTrainer: 4\n4 Ultra Ball SVI 196\n\nEnergy: 5\n5 Basic {R} Energy SVE 2'
  },
  {
    slug: 'one-piece',
    name: 'One Piece',
    categoryId: 68,
    source: 'OPTCGSim, Egman o Limitless',
    example: '1xOP01-001\n4xOP01-016\n4 OP01-025 Roronoa Zoro'
  },
  {
    slug: 'magic',
    name: 'Magic',
    categoryId: 1,
    source: 'Arena, MTGO, Moxfield o Archidekt',
    example: 'Deck\n4 Lightning Bolt (2X2) 117\n20 Mountain\n\nSideboard\n2 Pyroblast'
  }
];

export function getDeckGame(slug) {
  return DECK_GAMES.find((game) => game.slug === slug) || null;
}
