'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../lib/AuthContext';
import styles from './vender.module.css';

export default function StartSelling() {
  const router = useRouter();
  const { user, isAuthenticated, isLoading, apiRequest, refreshToken } = useAuth();
  const [error, setError] = useState('');
  const [isStarting, setIsStarting] = useState(false);

  async function start() {
    setIsStarting(true);
    setError('');
    try {
      const response = await apiRequest('/api/sell', { method: 'POST' });
      if (!response.ok) throw new Error((await response.json()).error);
      // The session carries the role, so it has to be renewed before opening the panel.
      if (await refreshToken()) router.push('/vendor/onboarding');
    } catch (startError) {
      setError(startError.message || 'No se pudo iniciar tu solicitud');
      setIsStarting(false);
    }
  }

  if (isLoading) return null;
  if (!isAuthenticated) {
    return (
      <div className={styles.actions}>
        <Link href="/auth/register?vendor=1" className={styles.button}>Crear cuenta para vender</Link>
        <Link href="/auth/login?redirect=/vender" className={styles.link}>Ya tengo cuenta</Link>
      </div>
    );
  }
  return (
    <div className={styles.actions}>
      {user.role === 'vendor' ? (
        <Link href="/vendor/onboarding" className={styles.button}>Ver mi solicitud</Link>
      ) : (
        <button type="button" className={styles.button} onClick={start} disabled={isStarting}>
          {isStarting ? 'Abriendo...' : 'Empezar mi solicitud'}
        </button>
      )}
      {error && <p role="alert" className={styles.error}>{error}</p>}
    </div>
  );
}
