import { NextResponse } from 'next/server';
import { searchCards } from '../../../../lib/search/catalogSearch';

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const filters = Object.fromEntries(searchParams.entries());
    const result = await searchCards(filters);
    return NextResponse.json(result);
  } catch (error) {
    console.error('Search error:', error);
    return NextResponse.json({ products: [], total: 0, page: 1, limit: 24, totalPages: 1, degraded: true }, { status: 500 });
  }
}
