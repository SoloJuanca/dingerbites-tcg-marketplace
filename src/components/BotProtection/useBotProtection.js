'use client';

import { useState } from 'react';

// La clave de sitio es pública. Sin ella no se muestra ni se exige la comprobación.
export const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || '';

export const BOT_CHECK_PENDING_MESSAGE =
  'Completa la comprobación de seguridad. Si no aparece, recarga la página.';

/** Estado compartido por los formularios que usan <BotProtection>. */
export function useBotProtection() {
  const [honeypot, setHoneypot] = useState('');
  const [token, setToken] = useState('');
  const [attempt, setAttempt] = useState(0);

  return {
    isReady: !SITE_KEY || Boolean(token),
    payload: { website: honeypot, turnstileToken: token },
    reset: () => {
      setToken('');
      setAttempt((n) => n + 1);
    },
    widgetKey: attempt,
    widgetProps: { honeypot, onHoneypotChange: setHoneypot, onToken: setToken }
  };
}
