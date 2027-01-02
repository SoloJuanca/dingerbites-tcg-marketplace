import { NextResponse } from 'next/server';
import { deletePost, getOwnPost, updatePost } from '../../../../../lib/db/partners';
import { normalizePost } from '../../../../../lib/partners/validatePartner';
import { withPartner } from '../../../../../lib/partners/withPartner';
import { jsonError } from '../../../../../lib/security';

const GONE = 'La publicación ya no existe';

// PUT /api/partner/posts/:id
export const PUT = withPartner(async (request, { partner, params }) => {
  const current = await getOwnPost(params.id, partner.id);
  if (!current) return jsonError(GONE, 404);
  const post = normalizePost(await request.json().catch(() => null), partner, current);
  const updated = await updatePost(current.id, partner.id, post);
  return updated ? NextResponse.json({ post: updated }) : jsonError(GONE, 404);
}, 'No se pudo guardar la publicación');

// DELETE /api/partner/posts/:id
export const DELETE = withPartner(async (_request, { partner, params }) =>
  (await deletePost(params.id, partner.id)) ? NextResponse.json({ success: true }) : jsonError(GONE, 404),
'No se pudo borrar la publicación');
