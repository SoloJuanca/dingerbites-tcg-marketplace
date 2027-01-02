import { NextResponse } from 'next/server';
import { listAllDecks } from '../../../lib/db/decks';
import { listOwnPosts, updatePartner } from '../../../lib/db/partners';
import { normalizeProfile } from '../../../lib/partners/validatePartner';
import { withPartner } from '../../../lib/partners/withPartner';

// GET /api/partner - everything the panel shows
export const GET = withPartner(async (_request, { partner }) => {
  const [posts, decks] = await Promise.all([listOwnPosts(partner.id), listAllDecks(partner.id)]);
  return NextResponse.json({ partner, posts, decks });
}, 'No se pudo cargar tu panel');

// PUT /api/partner - saves the profile
export const PUT = withPartner(async (request, { partner }) => {
  const profile = normalizeProfile(await request.json().catch(() => null), partner);
  return NextResponse.json({ partner: await updatePartner(partner.id, profile) });
}, 'No se pudo guardar tu perfil');
