import { NextResponse } from 'next/server';
import { getInvitationUrl, sendPartnerInvitationEmail } from '../../../../lib/accountEmails';
import { authenticateAdmin } from '../../../../lib/auth';
import {
  INVITATION_DAYS, createInvitation, listOpenInvitations, listPartnersAdmin, listPublishedContent
} from '../../../../lib/db/partners';
import { normalizePartnerName } from '../../../../lib/partners/validatePartner';
import { jsonError, normalizeEmail } from '../../../../lib/security';
import { ValidationError } from '../../../../lib/vendorApplication';

// GET /api/admin/partners
export async function GET(request) {
  try {
    if (!(await authenticateAdmin(request))) return jsonError('No autorizado', 401);
    const [partners, invitations, content] = await Promise.all([
      listPartnersAdmin(), listOpenInvitations(), listPublishedContent()
    ]);
    return NextResponse.json({ partners, invitations, content });
  } catch (error) {
    console.error('Error listing partners:', error);
    return jsonError('No se pudieron cargar los partners', 500);
  }
}

// POST /api/admin/partners - invites { email, display_name }; inviting again replaces the link
export async function POST(request) {
  try {
    const admin = await authenticateAdmin(request);
    if (!admin) return jsonError('No autorizado', 401);
    const body = await request.json().catch(() => null);
    const email = typeof body?.email === 'string' ? normalizeEmail(body.email) : '';
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return jsonError('Escribe un correo válido', 400);
    const displayName = normalizePartnerName(body.display_name);

    const { invitation, token } = await createInvitation({ email, displayName, adminUserId: admin.id });
    const link = getInvitationUrl(token);
    // The link is also shown to the admin, so a mail failure does not block the invitation.
    const sent = await sendPartnerInvitationEmail({ email, name: displayName, url: link, days: INVITATION_DAYS })
      .catch((error) => ({ success: false, error }));
    if (!sent?.success) console.error('Partner invitation email failed:', sent?.error);
    return NextResponse.json({ invitation, link, emailSent: Boolean(sent?.success) }, { status: 201 });
  } catch (error) {
    if (error instanceof ValidationError) return jsonError(error.message, 400);
    console.error('Error inviting a partner:', error);
    return jsonError('No se pudo crear la invitación', 500);
  }
}
