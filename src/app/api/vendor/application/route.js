import { NextResponse, after } from 'next/server';
import { authenticateVendor } from '../../../../lib/auth';
import { sendNewApplicationEmail } from '../../../../lib/accountEmails';
import { notifyAdmins } from '../../../../lib/db/notifications';
import { getBankAccount } from '../../../../lib/db/payouts';
import { getVendorByUserId, submitApplication } from '../../../../lib/db/vendors';
import { jsonError } from '../../../../lib/security';
import { getRequirements } from '../../../../lib/vendorApplication';

// POST /api/vendor/application - Sends the application to review
export async function POST(request) {
  try {
    const user = await authenticateVendor(request);
    if (!user) return jsonError('No autorizado', 401);
    const vendor = await getVendorByUserId(user.id);
    if (!vendor || vendor.is_platform) return jsonError('Vendedor no encontrado', 404);

    const missing = getRequirements(vendor, user, await getBankAccount(vendor.id)).filter((item) => !item.done);
    if (missing.length > 0) {
      return jsonError(`Te falta: ${missing.map((item) => item.label).join('; ')}`, 400, 'INCOMPLETE');
    }

    const submitted = await submitApplication(vendor.id, user.id);
    if (!submitted) return jsonError('Tu solicitud ya se envió', 409);

    after(async () => {
      try {
        await notifyAdmins({
          type: 'vendor_application',
          title: 'Nueva solicitud de vendedor',
          message: `${submitted.display_name} espera tu revisión.`,
          link: `/admin/vendors/${submitted.id}`
        });
        await sendNewApplicationEmail({ vendor: submitted });
      } catch (error) {
        console.error('Error notifying a seller application:', error);
      }
    });
    return NextResponse.json({ vendor: submitted });
  } catch (error) {
    console.error('Error submitting a seller application:', error);
    return jsonError('No se pudo enviar tu solicitud', 500);
  }
}
