import Header from '../../components/Header/Header';
import Footer from '../../components/Footer/Footer';
import CatalogClient from '../../components/Catalog/CatalogClient';
import { searchCards, getCategoryFacetCounts } from '../../lib/search/catalogSearch';

export const dynamic = 'force-dynamic';

const TCG_CONDITIONS = [
  { value: 'NM', label: 'Near Mint' },
  { value: 'LP', label: 'Lightly Played' },
  { value: 'MP', label: 'Moderately Played' },
  { value: 'HP', label: 'Heavily Played' },
  { value: 'DM', label: 'Damaged' },
  { value: 'SEALED', label: 'Sellado' },
  { value: 'OPENED', label: 'Abierto' }
];

function normalizeFilters(sp = {}) {
  return {
    q: sp.q || sp.search || '',
    tcgCategoryId: sp.tcgCategoryId || '',
    tcgGroupId: sp.tcgGroupId || '',
    condition: sp.condition || '',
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

  return (
    <>
      <Header />
      <CatalogClient
        categories={categories}
        manufacturerBrands={[]}
        franchiseBrands={[]}
        conditions={TCG_CONDITIONS}
        priceRange={{ min: 0, max: 10000 }}
        filters={{ ...filters, mode: 'tcg', search: filters.q, currentPage: initialResult.page }}
        initialResult={initialResult}
      />
      <Footer />
    </>
  );
}
