import { NextResponse } from 'next/server';
import { deleteDeck, updateDeck } from '../../../../../lib/db/decks';
import { normalizeDeck } from '../../../../../lib/decks/validateDeck';
import { withPartner } from '../../../../../lib/partners/withPartner';
import { jsonError } from '../../../../../lib/security';

// PUT /api/partner/decks/:id
export const PUT = withPartner(async (request, { partner, params }) => {
  const { deck, error } = normalizeDeck(await request.json().catch(() => null));
  if (error) return jsonError(error, 400);
  const updated = await updateDeck(params.id, deck, partner.id);
  return updated ? NextResponse.json({ deck: updated }) : jsonError('El deck ya no existe', 404);
}, 'No se pudo guardar el deck');

// DELETE /api/partner/decks/:id
export const DELETE = withPartner(async (_request, { partner, params }) =>
  (await deleteDeck(params.id, partner.id)) ? NextResponse.json({ success: true }) : jsonError('El deck ya no existe', 404),
'No se pudo borrar el deck');
