import { searchCards } from './search/catalogSearch';

export function searchProductsForCatalogCached(filters, options = { allowFallback: true }) {
  return searchCards(filters);
}
