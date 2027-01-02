import { NextResponse } from 'next/server';
import { authenticateAdmin } from '../../../../../lib/auth';
import { deleteDeck, updateDeck } from '../../../../../lib/db/decks';
import { normalizeDeck } from '../../../../../lib/decks/validateDeck';
import { jsonError } from '../../../../../lib/security';

// PUT /api/admin/decks/:id
export async function PUT(request, { params }) {
  try {
    if (!(await authenticateAdmin(request))) return jsonError('No autorizado', 401);
    const { deck, error } = normalizeDeck(await request.json().catch(() => null));
    if (error) return jsonError(error, 400);
    const updated = await updateDeck((await params).id, deck);
    return updated ? NextResponse.json({ deck: updated }) : jsonError('El deck ya no existe', 404);
  } catch (error) {
    console.error('Error updating a deck:', error);
    return jsonError('No se pudo guardar el deck', 500);
  }
}

// DELETE /api/admin/decks/:id
export async function DELETE(request, { params }) {
  try {
    if (!(await authenticateAdmin(request))) return jsonError('No autorizado', 401);
    return (await deleteDeck((await params).id)) ? NextResponse.json({ success: true }) : jsonError('El deck ya no existe', 404);
  } catch (error) {
    console.error('Error deleting a deck:', error);
    return jsonError('No se pudo borrar el deck', 500);
  }
}
