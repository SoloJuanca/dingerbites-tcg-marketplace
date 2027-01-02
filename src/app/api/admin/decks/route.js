import { NextResponse } from 'next/server';
import { authenticateAdmin } from '../../../../lib/auth';
import { createDeck, listAllDecks } from '../../../../lib/db/decks';
import { normalizeDeck } from '../../../../lib/decks/validateDeck';
import { jsonError } from '../../../../lib/security';

// GET /api/admin/decks
export async function GET(request) {
  try {
    if (!(await authenticateAdmin(request))) return jsonError('No autorizado', 401);
    return NextResponse.json({ decks: await listAllDecks() });
  } catch (error) {
    console.error('Error listing decks:', error);
    return jsonError('No se pudieron cargar los decks', 500);
  }
}

// POST /api/admin/decks
export async function POST(request) {
  try {
    const admin = await authenticateAdmin(request);
    if (!admin) return jsonError('No autorizado', 401);
    const { deck, error } = normalizeDeck(await request.json().catch(() => null));
    if (error) return jsonError(error, 400);
    return NextResponse.json({ deck: await createDeck(deck, admin.id) }, { status: 201 });
  } catch (error) {
    console.error('Error creating a deck:', error);
    return jsonError('No se pudo guardar el deck', 500);
  }
}
