'use client';

import { useState } from 'react';
import Link from 'next/link';
import styles from '../vender/vender.module.css';

// The email is confirmed with a button, not by opening the page: mail scanners open links too.
export default function VerifyEmail({ token }) {
  const [status, setStatus] = useState(token ? 'idle' : 'invalid');

  async function confirm() {
    setStatus('loading');
    try {
      const response = await fetch('/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token })
      });
      setStatus(response.ok ? 'done' : response.status === 400 ? 'invalid' : 'error');
    } catch {
      setStatus('error');
    }
  }

  if (status === 'done') {
    return (
      <main className={styles.page}>
        <h1 className={styles.title}>Correo confirmado</h1>
        <p className={styles.intro}>Ya puedes continuar con tu solicitud de vendedor.</p>
        <Link href="/vendor/onboarding" className={styles.button}>Ir a mi solicitud</Link>
      </main>
    );
  }
  if (status === 'invalid') {
    return (
      <main className={styles.page}>
        <h1 className={styles.title}>Este enlace ya no sirve</h1>
        <p className={styles.intro}>Venció o enviamos uno más nuevo. Pide otro desde tu solicitud.</p>
        <Link href="/vendor/onboarding" className={styles.button}>Pedir otro enlace</Link>
      </main>
    );
  }
  return (
    <main className={styles.page}>
      <h1 className={styles.title}>Confirma tu correo</h1>
      <p className={styles.intro}>Toca el botón para confirmar que este correo es tuyo.</p>
      <div className={styles.actions}>
        <button type="button" className={styles.button} onClick={confirm} disabled={status === 'loading'}>
          {status === 'loading' ? 'Confirmando...' : 'Confirmar mi correo'}
        </button>
        {status === 'error' && <p role="alert" className={styles.error}>No se pudo confirmar. Intenta de nuevo.</p>}
      </div>
    </main>
  );
}
