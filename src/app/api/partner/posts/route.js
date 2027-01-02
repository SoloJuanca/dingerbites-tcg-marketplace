import { NextResponse } from 'next/server';
import { createPost } from '../../../../lib/db/partners';
import { normalizePost } from '../../../../lib/partners/validatePartner';
import { withPartner } from '../../../../lib/partners/withPartner';

// POST /api/partner/posts
export const POST = withPartner(async (request, { partner }) => {
  const post = normalizePost(await request.json().catch(() => null), partner);
  return NextResponse.json({ post: await createPost(partner.id, post) }, { status: 201 });
}, 'No se pudo guardar la publicación');
