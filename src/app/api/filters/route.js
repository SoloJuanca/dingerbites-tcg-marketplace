import { NextResponse } from 'next/server';
import { getCategoryFacetCounts } from '../../../lib/search/catalogSearch';

export async function GET() {
  const facets = await getCategoryFacetCounts();
  return NextResponse.json(facets);
}
