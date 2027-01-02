import { NextResponse } from 'next/server';
import { isCronRequest } from '../../../../lib/cronAuth';
import { runCatalogSync } from '../../../../lib/catalogSync';

export const maxDuration = 300;

// Called once a day by Vercel (vercel.json), after tcgcsv publishes its build.
export async function GET(request) {
  if (!isCronRequest(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    return NextResponse.json(await runCatalogSync({ budgetMs: 240000 }));
  } catch (error) {
    console.error('Catalog sync failed:', error);
    return NextResponse.json({ error: error.message }, { status: 502 });
  }
}
