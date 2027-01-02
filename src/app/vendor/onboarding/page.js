'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import VendorLayout from '../../../components/vendor/VendorLayout/VendorLayout';
import { useAuth } from '../../../lib/AuthContext';
import { MAX_PHOTOS } from '../../../lib/vendorApplication';
import styles from '../vendor.module.css';

const FIELDS = ['display_name', 'contact_phone', 'about', 'rfc', 'fiscal_name'];

function toForm(vendor) {
  return {
    ...Object.fromEntries(FIELDS.map((key) => [key, vendor[key] || ''])),
    links: vendor.links.join('\n')
  };
}

function StatusMessage({ vendor }) {
  if (vendor.is_platform) return <div className={styles.success}>Esta es la tienda de Dingerbites. No necesita revisión.</div>;
  switch (vendor.status) {
    case 'in_review':
      return <div className={styles.alert}>Recibimos tu solicitud y la estamos revisando. Te avisaremos por correo.</div>;
    case 'active':
      return (
        <div className={styles.success}>
          Tu tienda está aprobada.{' '}
          {vendor.charges_enabled
            ? <Link href="/vendor/listings/create">Publica una carta</Link>
            : 'Stripe todavía no habilita tus cobros, así que tus ofertas no se muestran.'}
          {vendor.max_active_offers !== null && ` Tope actual: ${vendor.max_active_offers} ofertas activas.`}
          {vendor.max_offer_price !== null && ` Precio máximo por carta: $${vendor.max_offer_price} MXN.`}
        </div>
      );
    case 'rejected':
      return <div className={styles.alert}><strong>Tu solicitud necesita cambios:</strong> {vendor.review_note}</div>;
    case 'suspended':
      return <div className={styles.alert}><strong>Tu tienda está suspendida:</strong> {vendor.review_note}</div>;
    default:
      return <p>Completa estos pasos y envía tu solicitud. Podrás publicar cuando la aprobemos.</p>;
  }
}

export default function VendorOnboardingPage() {
  const { apiRequest, isAuthenticated } = useAuth();
  const [profile, setProfile] = useState(null);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState(null);

  /** Calls the API and shows its error, if any. Returns the data, or null. */
  const call = useCallback(async (name, url, options) => {
    setBusy(name);
    setNotice(null);
    try {
      const response = await apiRequest(url, options);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      return data;
    } catch (error) {
      setNotice({ isError: true, text: error.message || 'Algo salió mal. Intenta de nuevo.' });
      return null;
    } finally {
      setBusy('');
    }
  }, [apiRequest]);

  const load = useCallback(async () => {
    const data = await call('load', '/api/vendor/profile');
    if (data) {
      setProfile(data);
      setForm(toForm(data.vendor));
    }
  }, [call]);

  useEffect(() => {
    if (isAuthenticated) load();
    // Only when the session is ready: `load` changes with every session renewal.
  }, [isAuthenticated]);

  // Sends only what has something written, so the application can be saved by parts.
  function save() {
    const changes = Object.fromEntries(FIELDS.filter((key) => form[key].trim()).map((key) => [key, form[key]]));
    return call('save', '/api/vendor/profile', {
      method: 'PATCH',
      body: JSON.stringify({ ...changes, links: form.links.split('\n') })
    });
  }

  async function handleSave(event) {
    event.preventDefault();
    const data = await save();
    if (!data) return;
    setProfile(data);
    setForm(toForm(data.vendor));
    setNotice({ text: 'Guardamos tus datos.' });
  }

  async function handleSubmit() {
    if (!(await save())) return;
    if (await call('submit', '/api/vendor/application', { method: 'POST' })) await load();
  }

  async function handleResend() {
    const data = await call('email', '/api/auth/resend-verification', { method: 'POST' });
    if (data) setNotice({ text: data.message });
  }

  async function handleStripe() {
    const data = await call('stripe', '/api/vendor/profile', { method: 'POST' });
    if (data) window.location.href = data.url;
  }

  const setPhotos = (data) => data && load();

  async function handlePhoto(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    const body = new FormData();
    body.append('file', file);
    setPhotos(await call('photo', '/api/vendor/application/photos', { method: 'POST', body }));
  }

  const handleRemovePhoto = async (url) =>
    setPhotos(await call('photo', `/api/vendor/application/photos?url=${encodeURIComponent(url)}`, { method: 'DELETE' }));

  const message = notice && (
    <div role={notice.isError ? 'alert' : 'status'} className={notice.isError ? styles.alert : styles.success}>{notice.text}</div>
  );

  if (!profile) {
    return <VendorLayout><section className={styles.page}><h1>Mi solicitud</h1>{message || <p>Cargando...</p>}</section></VendorLayout>;
  }

  const { vendor, requirements, canEdit } = profile;
  const actions = {
    email: ['Enviar enlace', handleResend],
    stripe: [vendor.stripe_account_id ? 'Continuar en Stripe' : 'Ir a Stripe', handleStripe]
  };
  const field = (key) => ({
    id: key,
    value: form[key],
    onChange: (event) => setForm({ ...form, [key]: event.target.value })
  });

  return (
    <VendorLayout>
      <section className={styles.page}>
        <h1>Mi solicitud</h1>
        <StatusMessage vendor={vendor} />

        {!vendor.is_platform && (
          <ul className={styles.checklist}>
            {requirements.map(({ key, label, done }) => (
              <li key={key}>
                <span className={done ? styles.done : styles.pending}>{done ? 'Listo' : 'Falta'}</span>
                <span>{label}</span>
                {!done && actions[key] && (
                  <button type="button" className={styles.buttonSecondary} onClick={actions[key][1]} disabled={Boolean(busy)}>
                    {actions[key][0]}
                  </button>
                )}
                {!done && key === 'ship_from' && <Link href="/vendor/ship-from" className={styles.buttonSecondary}>Agregar</Link>}
              </li>
            ))}
          </ul>
        )}

        {canEdit && !vendor.is_platform && (
          <form className={styles.form} onSubmit={handleSave}>
            <div className={styles.field}>
              <label htmlFor="display_name">Nombre de la tienda</label>
              <input {...field('display_name')} maxLength={60} />
            </div>
            <div className={styles.field}>
              <label htmlFor="contact_phone">Teléfono</label>
              <input {...field('contact_phone')} type="tel" autoComplete="tel" />
            </div>
            <div className={styles.field}>
              <label htmlFor="about">Qué vendes y desde cuándo</label>
              <textarea {...field('about')} rows={4} maxLength={1000} />
            </div>
            <div className={styles.field}>
              <label htmlFor="links">Enlaces a tus redes o tienda, uno por línea</label>
              <textarea {...field('links')} rows={3} placeholder="https://instagram.com/tu-tienda" />
            </div>
            <div className={styles.field}>
              <label htmlFor="photo">Fotos de tu inventario ({vendor.inventory_photos.length} de {MAX_PHOTOS})</label>
              <div className={styles.photos}>
                {vendor.inventory_photos.map((url, index) => (
                  <div key={url}>
                    <img src={url} alt={`Inventario ${index + 1}`} />
                    <button type="button" className={styles.buttonSecondary} onClick={() => handleRemovePhoto(url)} disabled={Boolean(busy)}>Quitar</button>
                  </div>
                ))}
              </div>
              {vendor.inventory_photos.length < MAX_PHOTOS && (
                <input id="photo" type="file" accept="image/jpeg,image/png,image/webp" onChange={handlePhoto} disabled={Boolean(busy)} />
              )}
            </div>
            <div className={styles.field}>
              <label htmlFor="rfc">RFC</label>
              <input {...field('rfc')} maxLength={16} autoCapitalize="characters" />
            </div>
            <div className={styles.field}>
              <label htmlFor="fiscal_name">Nombre fiscal, como aparece en tu constancia</label>
              <input {...field('fiscal_name')} maxLength={120} />
            </div>
            <div className={styles.actions}>
              <button type="submit" className={styles.buttonSecondary} disabled={Boolean(busy)}>
                {busy === 'save' ? 'Guardando...' : 'Guardar'}
              </button>
              <button type="button" className={styles.button} onClick={handleSubmit} disabled={Boolean(busy)}>
                {busy === 'submit' ? 'Enviando...' : 'Enviar a revisión'}
              </button>
            </div>
          </form>
        )}
        {message}
      </section>
    </VendorLayout>
  );
}
