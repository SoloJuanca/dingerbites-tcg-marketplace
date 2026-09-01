import { NextResponse } from 'next/server';
import { searchCards } from '../../../lib/search/catalogSearch';

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const filters = Object.fromEntries(searchParams.entries());
  const result = await searchCards(filters);
  return NextResponse.json(result);
}
