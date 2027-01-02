'use client';

import { useEffect, useRef } from 'react';
import { SITE_KEY } from './useBotProtection';
import styles from './BotProtection.module.css';

const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

let scriptPromise;
function loadTurnstile() {
  scriptPromise ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () => resolve(window.turnstile);
    script.onerror = () => {
      scriptPromise = undefined;
      script.remove();
      reject(new Error('Turnstile script failed to load'));
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

/**
 * Campo trampa + Cloudflare Turnstile. Cada comprobación sirve para un solo envío: después de
 * un error hay que cambiar la `key` del componente para pedir otra.
 * `action` debe ser la misma que exige la ruta de la API.
 */
export default function BotProtection({ action, honeypot, onHoneypotChange, onToken }) {
  const containerRef = useRef(null);
  const onTokenRef = useRef(onToken);

  useEffect(() => {
    onTokenRef.current = onToken;
  }, [onToken]);

  useEffect(() => {
    if (!SITE_KEY) return undefined;
    let cancelled = false;
    let widgetId;

    loadTurnstile()
      .then((turnstile) => {
        if (cancelled || !containerRef.current) return;
        widgetId = turnstile.render(containerRef.current, {
          sitekey: SITE_KEY,
          action,
          language: 'es',
          callback: (token) => onTokenRef.current(token),
          'expired-callback': () => onTokenRef.current(''),
          'error-callback': () => onTokenRef.current('')
        });
      })
      .catch((error) => console.error(error));

    return () => {
      cancelled = true;
      if (widgetId !== undefined) window.turnstile?.remove(widgetId);
    };
  }, [action]);

  return (
    <>
      <div className={styles.honeypot} aria-hidden="true">
        <label htmlFor="website">No llenes este campo</label>
        <input
          type="text"
          id="website"
          name="website"
          value={honeypot}
          onChange={(e) => onHoneypotChange(e.target.value)}
          tabIndex={-1}
          autoComplete="off"
        />
      </div>
      {SITE_KEY && <div ref={containerRef} className={styles.widget} />}
    </>
  );
}
