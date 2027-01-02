import { NextResponse } from 'next/server';
import { listSets } from '../../../../../lib/db/catalog';

export async function GET(request, { params }) {
  try {
    const categoryId = Number((await params).categoryId);
    if (!Number.isSafeInteger(categoryId)) return NextResponse.json({ error: 'Juego inválido' }, { status: 400 });
    const sets = await listSets(categoryId);
    return NextResponse.json({
      results: sets.map((set) => ({ groupId: set.group_id, name: set.name, abbreviation: set.abbreviation }))
    });
  } catch (error) {
    console.error('Error listing sets:', error);
    return NextResponse.json({ error: 'No se pudieron cargar los sets' }, { status: 500 });
  }
}
