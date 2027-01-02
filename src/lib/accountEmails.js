// Emails about the account and the seller application.
import { sendEmail } from './emailService';

const siteUrl = () => (process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3001').replace(/\/$/, '');

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Every text is escaped here, so callers pass plain text. */
export function renderEmail({ title, paragraphs, button }) {
  return `<!DOCTYPE html>
<html lang="es">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:24px;background:#f4f4f4;font-family:Arial,sans-serif;line-height:1.6;color:#4a5568;">
<div style="max-width:600px;margin:0 auto;background:#ffffff;padding:32px;border-radius:8px;">
<h1 style="margin:0 0 16px;font-size:24px;color:#2d3748;">${escapeHtml(title)}</h1>
${paragraphs.filter(Boolean).map((text) => `<p style="margin:0 0 16px;">${escapeHtml(text)}</p>`).join('\n')}
${button ? `<p style="margin:24px 0;text-align:center;"><a href="${escapeHtml(button.url)}" style="display:inline-block;background:#6b21a8;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 24px;border-radius:8px;">${escapeHtml(button.label)}</a></p>
<p style="margin:0;font-size:13px;word-break:break-all;">Si el botón no funciona, abre este enlace: ${escapeHtml(button.url)}</p>` : ''}
</div></body></html>`;
}

const send = (email, subject, content) =>
  sendEmail({ to: [{ email }], subject, htmlContent: renderEmail(content) });

export function sendVerificationEmail({ email, name, token }) {
  return send(email, 'Confirma tu correo - Dingerbites TCG', {
    title: 'Confirma tu correo',
    paragraphs: [`Hola, ${name}. Confirma que este correo es tuyo. El enlace vence en 24 horas.`, 'Si no creaste una cuenta, ignora este mensaje.'],
    button: { label: 'Confirmar mi correo', url: `${siteUrl()}/verificar?token=${token}` }
  });
}

export function sendNewApplicationEmail({ vendor }) {
  const email = process.env.ADMIN_EMAIL;
  if (!email) return { success: false, error: 'ADMIN_EMAIL is not set' };
  return send(email, `Nueva solicitud de vendedor: ${vendor.display_name}`, {
    title: 'Hay una solicitud por revisar',
    paragraphs: [`${vendor.display_name} quiere vender en el marketplace.`],
    button: { label: 'Revisar solicitud', url: `${siteUrl()}/admin/vendors/${vendor.id}` }
  });
}

const DECISIONS = {
  approve: ['Tu tienda fue aprobada', 'Ya puedes publicar tus cartas.'],
  reject: ['Tu solicitud necesita cambios', 'Corrige lo siguiente y vuelve a enviarla:'],
  suspend: ['Tu tienda está suspendida', 'Tus ofertas ya no aparecen en el catálogo. Motivo:'],
  reinstate: ['Tu tienda está activa otra vez', 'Tus ofertas vuelven a aparecer en el catálogo.']
};

/** Title and message of a decision, used by the email and by the notification on the site. */
export function describeDecision(action, note) {
  const [title, message] = DECISIONS[action];
  return { title, message: note ? `${message} ${note}` : message };
}

export function sendVendorDecisionEmail({ email, action, note }) {
  const { title, message } = describeDecision(action, note);
  return send(email, `${title} - Dingerbites TCG`, {
    title,
    paragraphs: [message],
    button: { label: 'Ir a mi panel', url: `${siteUrl()}/vendor/onboarding` }
  });
}

export const getInvitationUrl = (token) => `${siteUrl()}/partner/invitacion?token=${token}`;

export function sendPartnerInvitationEmail({ email, name, url, days }) {
  return send(email, 'Te invitamos a ser partner de Dingerbites TCG', {
    title: 'Te invitamos a ser partner',
    paragraphs: [
      `Hola, ${name}. Queremos que tengas tu propia página en Dingerbites TCG para compartir tus videos, blogs, decks y redes sociales.`,
      `La invitación es solo para este correo y vence en ${days} días. Si ya tienes cuenta, entra con ella; si no, puedes crearla desde el enlace.`
    ],
    button: { label: 'Aceptar invitación', url }
  });
}
