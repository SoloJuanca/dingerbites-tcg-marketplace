import { searchCards, listSetsWithCards } from './search/catalogSearch';

const CARDS_PER_SECTION = 8;

/** What a game's landing page shows. While nobody sells that game yet, it shows its catalog. */
export async function getGameLanding(game) {
  const filters = { tcgCategoryId: game.tcgCategoryIds.join(','), limit: CARDS_PER_SECTION };

  const [forSale, sealed, sets] = await Promise.all([
    searchCards(filters),
    searchCards({ ...filters, condition: 'SEALED' }),
    listSetsWithCards(game.tcgCategoryIds)
  ]);

  const hasOffers = forSale.total > 0;
  const cards = hasOffers ? forSale : await searchCards({ ...filters, inStockOnly: 'false' });

  return { hasOffers, cards: cards.products, sealed: sealed.products, sets };
}
