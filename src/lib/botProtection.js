import { normalizeEmail } from './security';

const TURNSTILE_VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/** El marketplace usa su propio widget de Turnstile: las claves de la tienda solo sirven en su dominio. */
export function isBotCheckConfigured() {
  return Boolean(process.env.TURNSTILE_SECRET_KEY?.trim() && process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim());
}

function getExpectedHostnames() {
  const hostnames = (process.env.TURNSTILE_HOSTNAMES || '')
    .split(',')
    .map((hostname) => hostname.trim())
    .filter(Boolean);
  // Nunca en producción: cualquiera puede abrir el widget en su propio localhost.
  if (process.env.NODE_ENV === 'development') hostnames.push('localhost', '127.0.0.1');
  return hostnames;
}

/**
 * Valida la comprobación de Cloudflare Turnstile: que sea buena, que se haya hecho en nuestro
 * dominio y que sea para este formulario (`expectedAction`), no reciclada de otro.
 * Sin las claves de Turnstile no se exige.
 */
export async function isHumanRequest(turnstileToken, ip, expectedAction) {
  if (!isBotCheckConfigured()) return true;
  const secret = process.env.TURNSTILE_SECRET_KEY.trim();
  if (typeof turnstileToken !== 'string' || !turnstileToken || turnstileToken.length > 2048) return false;

  try {
    const response = await fetch(TURNSTILE_VERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret, response: turnstileToken, remoteip: ip }),
      signal: AbortSignal.timeout(8000)
    });
    const result = await response.json();
    const isHuman =
      result.success === true &&
      result.action === expectedAction &&
      getExpectedHostnames().includes(result.hostname);
    if (!isHuman) {
      console.warn('Turnstile rejected a request:', {
        errors: result['error-codes'],
        action: result.action,
        hostname: result.hostname
      });
    }
    return isHuman;
  } catch (error) {
    console.error('Turnstile verification failed:', error);
    return false;
  }
}

/** Campo invisible del formulario: una persona nunca lo llena. */
export function isHoneypotFilled(body) {
  return Boolean(body?.website);
}

/**
 * Forma única de un correo para contar intentos. Gmail ignora los puntos y lo que va
 * después de "+", y los bots lo usan para que un buzón parezca muchos.
 */
export function canonicalEmail(email) {
  const normalized = normalizeEmail(email);
  const at = normalized.lastIndexOf('@');
  if (at === -1) return normalized;
  const domain = normalized.slice(at + 1);
  const local = normalized.slice(0, at).split('+')[0];
  return domain === 'gmail.com' || domain === 'googlemail.com'
    ? `${local.replace(/\./g, '')}@gmail.com`
    : `${local}@${domain}`;
}

/** El nombre sale en los correos: sin esto, un bot puede mandar enlaces con nuestra marca. */
export function isValidPersonName(value) {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    value.length <= 60 &&
    !/[<>@/\\{}[\]\r\n]|www\.|\.(com|net|org|ru|xyz|info|mx)\b/i.test(value)
  );
}
