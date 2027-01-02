import { canonicalEmail, isBotCheckConfigured, isHumanRequest } from './botProtection';
import { HOUR_MS, clearRateLimits, consumeRateLimits, refundRateLimits } from './persistentRateLimit';

export const LOGIN_BOT_ACTION = 'login';

const mailboxRules = (email) => ({
  free: { key: `login:mailbox:${canonicalEmail(email)}`, limit: 3, windowMs: HOUR_MS },
  max: { key: `login:mailbox-max:${canonicalEmail(email)}`, limit: 20, windowMs: HOUR_MS }
});

/**
 * Aparta un intento de acceso antes de revisar la contraseña, para que muchas peticiones a la
 * vez no se cuelen. Los primeros intentos son libres; pasado cualquiera de esos topes hace falta
 * Turnstile, y con Turnstile hay un máximo por buzón y por IP.
 *
 * El tope total no bloquea a nadie: durante un ataque repartido solo pide la comprobación.
 * @returns {Promise<{ allowed: true, onSuccess: () => Promise<void> } | { allowed: false, reason: string }>}
 */
export async function reserveLoginAttempt({ email, ip, turnstileToken }) {
  const mailbox = mailboxRules(email);
  let rules = [
    mailbox.free,
    { key: `login:ip:${ip}`, limit: 10, windowMs: HOUR_MS },
    { key: 'login:total', limit: 60, windowMs: HOUR_MS }
  ];

  let isFree = false;
  try {
    isFree = (await consumeRateLimits(rules)).allowed;
  } catch (error) {
    // Con muchas peticiones a la vez el contador total se satura: ahí también se pide Turnstile.
    console.error('Login counters are unavailable, asking for the bot check:', error);
  }

  if (!isFree) {
    // Sin Turnstile configurado queda solo el máximo por buzón y por IP.
    if (isBotCheckConfigured() && !turnstileToken) return { allowed: false, reason: 'BOT_CHECK_REQUIRED' };
    if (!(await isHumanRequest(turnstileToken, ip, LOGIN_BOT_ACTION))) {
      return { allowed: false, reason: 'BOT_CHECK_FAILED' };
    }
    rules = [mailbox.max, { key: `login:ip-max:${ip}`, limit: 40, windowMs: HOUR_MS }];
    if (!(await consumeRateLimits(rules)).allowed) return { allowed: false, reason: 'RATE_LIMITED' };
  }

  return {
    allowed: true,
    // Solo cuentan los fallos. Un acceso correcto borra los de su buzón, no los de su IP:
    // si no, un atacante con cuenta propia podría reiniciar su contador.
    onSuccess: async () => {
      try {
        await refundRateLimits(rules);
        await clearLoginFailures(email);
      } catch (error) {
        console.error('Could not reset login counters:', error);
      }
    }
  };
}

export function clearLoginFailures(email) {
  const { free, max } = mailboxRules(email);
  return clearRateLimits([free, max]);
}
