import { NextResponse } from 'next/server';
import { createDeck } from '../../../../lib/db/decks';
import { normalizeDeck } from '../../../../lib/decks/validateDeck';
import { withPartner } from '../../../../lib/partners/withPartner';
import { jsonError } from '../../../../lib/security';

// POST /api/partner/decks
export const POST = withPartner(async (request, { partner, user }) => {
  const { deck, error } = normalizeDeck(await request.json().catch(() => null));
  if (error) return jsonError(error, 400);
  return NextResponse.json({ deck: await createDeck(deck, user.id, partner.id) }, { status: 201 });
}, 'No se pudo guardar el deck');
