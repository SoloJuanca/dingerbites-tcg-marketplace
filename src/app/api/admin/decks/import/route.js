import { NextResponse } from 'next/server';
import { authenticateAdmin } from '../../../../../lib/auth';
import { importDecks } from '../../../../../lib/db/decks';
import { getDeckGame } from '../../../../../lib/decks/games';
import { fetchTournamentDecks, TopDeckError } from '../../../../../lib/decks/topdeck';
import { jsonError } from '../../../../../lib/security';

export const maxDuration = 60;

// POST /api/admin/decks/import { game }
export async function POST(request) {
  try {
    const admin = await authenticateAdmin(request);
    if (!admin) return jsonError('No autorizado', 401);
    const game = getDeckGame((await request.json().catch(() => null))?.game);
    if (!game) return jsonError('Elige un juego', 400);
    const { events, decks, problems } = await fetchTournamentDecks(game.slug);
    const added = await importDecks(decks, admin.id);
    return NextResponse.json({
      events,
      added,
      known: decks.length - added,
      unreadable: problems.length,
      example: problems[0]?.slice(0, 120) || null
    });
  } catch (error) {
    if (error instanceof TopDeckError) return jsonError(error.message, 502);
    console.error('Error importing decks:', error);
    return jsonError('No se pudieron traer los decks', 500);
  }
}
