import { NextResponse } from 'next/server';
import { getCardWithOffers } from '../../../../lib/db/cards';

export async function GET(request, { params }) {
  const { slug } = await params;
  const card = await getCardWithOffers(slug);
  if (!card) {
    return NextResponse.json({ error: 'Carta no encontrada' }, { status: 404 });
  }
  return NextResponse.json({ card });
}
