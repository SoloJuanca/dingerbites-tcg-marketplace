import { authenticateUser } from '../auth';
import { getPartnerByUserId } from '../db/partners';
import { jsonError } from '../security';
import { ValidationError } from '../vendorApplication';

/** Wraps a route of the partner's panel: only an active partner gets in, as `partner`. */
export function withPartner(handler, failure) {
  return async (request, { params }) => {
    try {
      const user = await authenticateUser(request);
      if (!user) return jsonError('No autorizado', 401);
      const partner = await getPartnerByUserId(user.id);
      if (!partner) return jsonError('Tu cuenta no es de partner', 403, 'NOT_PARTNER');
      if (!partner.is_active) return jsonError('Tu página de partner está desactivada. Escríbenos si crees que es un error.', 403, 'PARTNER_INACTIVE');
      return await handler(request, { partner, user, params: await params });
    } catch (error) {
      if (error instanceof ValidationError) return jsonError(error.message, 400);
      console.error(`${failure}:`, error);
      return jsonError(failure, 500);
    }
  };
}
