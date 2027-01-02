import Header from '../../components/Header/Header';
import Footer from '../../components/Footer/Footer';
import CatalogClient from '../../components/Catalog/CatalogClient';
import { searchCards, getCategoryFacetCounts } from '../../lib/search/catalogSearch';
import { CONDITIONS, LANGUAGES, getConditionLabel } from '../../lib/offerLabels';

export const dynamic = 'force-dynamic';

function normalizeFilters(sp = {}) {
  return {
    q: sp.q || sp.search || '',
    tcgCategoryId: sp.tcgCategoryId || '',
    tcgGroupId: sp.tcgGroupId || '',
    condition: sp.condition || '',
    language: sp.language || '',
    rarity: sp.rarity || '',
    minPrice: sp.minPrice || '',
    maxPrice: sp.maxPrice || '',
    sortBy: sp.sortBy || 'newest',
    page: sp.page || '1',
    inStockOnly: sp.inStockOnly !== 'false'
  };
}

export default async function CatalogPage({ searchParams }) {
  const sp = await searchParams;
  const filters = normalizeFilters(sp);

  const [facets, initialResult] = await Promise.all([
    getCategoryFacetCounts(),
    searchCards(filters)
  ]);

  const categories = facets.tcgCategories.map((c) => ({
    id: String(c.id),
    name: c.name,
    slug: String(c.id),
    product_count: c.count
  }));

  // Only what has stock, plus what is already chosen so it can be removed.
  const inUse = (rows, chosen) => new Set([...rows.map((row) => row.name), ...chosen.split(',')]);
  const conditionsInUse = inUse(facets.conditions, filters.condition);
  const languagesInUse = inUse(facets.languages, filters.language);
  const extraFilters = [
    { param: 'language', title: 'Idioma', options: LANGUAGES.filter((item) => languagesInUse.has(item.value)) },
    { param: 'rarity', title: 'Rareza', options: facets.rarities }
  ].filter((filter) => filter.options.length > 0);

  return (
    <>
      <Header />
      <CatalogClient
        categories={categories}
        manufacturerBrands={[]}
        franchiseBrands={[]}
        conditions={CONDITIONS
          .filter((item) => conditionsInUse.has(item.value))
          .map((item) => ({ value: item.value, label: getConditionLabel(item.value) }))}
        extraFilters={extraFilters}
        priceRange={{ min: 0, max: 10000 }}
        filters={{ ...filters, mode: 'tcg', search: filters.q, currentPage: initialResult.page }}
        initialResult={initialResult}
      />
      <Footer />
    </>
  );
}
