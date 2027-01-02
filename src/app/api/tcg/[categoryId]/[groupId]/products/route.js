import { NextResponse } from 'next/server';
import { listSetCards } from '../../../../../../lib/db/catalog';

/** Cards of a set with their printings and prices. */
export async function GET(request, { params }) {
  try {
    const groupId = Number((await params).groupId);
    if (!Number.isSafeInteger(groupId)) return NextResponse.json({ error: 'Set inválido' }, { status: 400 });
    return NextResponse.json({ results: await listSetCards(groupId) });
  } catch (error) {
    console.error('Error listing cards:', error);
    return NextResponse.json({ error: 'No se pudieron cargar las cartas' }, { status: 500 });
  }
}
