'use client';

import { useEffect, useState } from 'react';
import VendorLayout from '../../../components/vendor/VendorLayout/VendorLayout';
import { getAuthToken } from '../../../lib/auth-client';
import styles from '../vendor.module.css';

export default function VendorOnboardingPage() {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetch('/api/vendor/profile', { headers: { Authorization: `Bearer ${getAuthToken()}` } })
      .then((r) => r.json())
      .then(setProfile)
      .catch(console.error);
  }, []);

  async function startOnboarding() {
    setLoading(true);
    const res = await fetch('/api/vendor/profile', {
      method: 'POST',
      headers: { Authorization: `Bearer ${getAuthToken()}` }
    });
    const data = await res.json();
    setLoading(false);
    if (data.url) window.location.href = data.url;
  }

  const vendor = profile?.vendor;

  return (
    <VendorLayout>
      <section className={styles.page}>
        <h1>Verificación Stripe Connect</h1>
        {!vendor?.details_submitted && (
          <div className={styles.alert}>Debes completar identidad y datos bancarios para publicar.</div>
        )}
        {vendor?.details_submitted && (
          <div className={styles.success}>Verificación completada. {vendor.charges_enabled ? 'Cobros habilitados.' : 'Pendiente de revisión.'}</div>
        )}
        <div className={styles.actions}>
          <button type="button" className={styles.button} onClick={startOnboarding} disabled={loading}>
            {loading ? 'Redirigiendo...' : vendor?.stripe_account_id ? 'Continuar verificación' : 'Conectar con Stripe'}
          </button>
        </div>
      </section>
    </VendorLayout>
  );
}
