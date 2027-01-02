import { NextResponse } from 'next/server';
import { listEnabledGames } from '../../../../lib/db/catalog';

export async function GET() {
  try {
    const games = await listEnabledGames();
    return NextResponse.json({ results: games.map((game) => ({ categoryId: game.category_id, name: game.name })) });
  } catch (error) {
    console.error('Error listing games:', error);
    return NextResponse.json({ error: 'No se pudieron cargar los juegos' }, { status: 500 });
  }
}
