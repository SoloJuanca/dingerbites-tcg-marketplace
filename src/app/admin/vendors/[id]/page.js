'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import AdminLayout from '../../../../components/admin/AdminLayout/AdminLayout';
import { useAuth } from '../../../../lib/AuthContext';
import { REVIEW_ACTION_LABELS, VENDOR_STATUSES } from '../../../../lib/vendorStatus';
import styles from '../vendors.module.css';

const formatDate = (value) => new Date(value).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' });

export default function AdminVendorDetailPage() {
  const { id } = useParams();
  const { apiRequest, isAuthenticated } = useAuth();
  const [detail, setDetail] = useState(null);
  const [form, setForm] = useState({ note: '', max_active_offers: '', max_offer_price: '' });
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  async function request(options) {
    setError('');
    setIsSaving(true);
    try {
      const response = await apiRequest(`/api/admin/vendors/${id}`, options);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setDetail(data);
      setForm({
        note: '',
        max_active_offers: data.vendor.max_active_offers ?? '',
        max_offer_price: data.vendor.max_offer_price ?? ''
      });
    } catch (requestError) {
      setError(requestError.message || 'Algo salió mal. Intenta de nuevo.');
    } finally {
      setIsSaving(false);
    }
  }

  useEffect(() => {
    if (isAuthenticated) request();
  }, [id, isAuthenticated]);

  if (!detail) {
    return <AdminLayout title="Vendedor"><div className={styles.page}>{error ? <p role="alert" className={styles.error}>{error}</p> : <p>Cargando...</p>}</div></AdminLayout>;
  }

  const { vendor, user, reviews, requirements, bankAccount } = detail;
  const status = VENDOR_STATUSES[vendor.status];
  const address = vendor.ship_from;
  const review = (action) => request({ method: 'PATCH', body: JSON.stringify({ action, ...form }) });
  const button = (action, label, className = styles.button) => (
    <button type="button" className={className} disabled={isSaving} onClick={() => review(action)}>{label}</button>
  );
  const field = (key) => ({ id: key, value: form[key], onChange: (event) => setForm({ ...form, [key]: event.target.value }) });

  const rows = [
    ['Correo', `${user.email}${user.is_verified ? ' (confirmado)' : ' (sin confirmar)'}`],
    ['Nombre', `${user.first_name} ${user.last_name}`],
    ['Teléfono', vendor.contact_phone],
    ['RFC', vendor.rfc],
    ['Nombre fiscal', vendor.fiscal_name],
    ['Origen', address && [`${address.street} ${address.number}`.trim(), address.city, address.state, address.postal_code].join(', ')],
    ['CLABE', bankAccount?.clabe],
    ['Titular de la cuenta', bankAccount && `${bankAccount.holder_name}${bankAccount.matches_fiscal_name ? '' : ' (no coincide con el nombre fiscal)'}`]
  ];

  return (
    <AdminLayout title={vendor.display_name}>
      <div className={styles.page}>
        <div className={styles.actions}>
          <Link href="/admin/vendors">Volver a vendedores</Link>
          <span className={styles.badge} style={{ backgroundColor: status.color }}>{status.label}</span>
        </div>

        <section className={styles.card}>
          <h2>Solicitud</h2>
          <p className={styles.about}>{vendor.about || 'Sin descripción'}</p>
          <ul>
            {vendor.links.map((url) => (
              <li key={url}><a href={url} target="_blank" rel="noopener noreferrer nofollow">{url}</a></li>
            ))}
          </ul>
          <div className={styles.photos}>
            {vendor.inventory_photos.map((url, index) => (
              <a key={url} href={url} target="_blank" rel="noopener noreferrer">
                <img src={url} alt={`Inventario ${index + 1}`} />
              </a>
            ))}
          </div>
          <dl className={styles.data}>
            {rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || 'Falta'}</dd></div>)}
          </dl>
          {requirements.some((item) => !item.done) && (
            <p>Falta: {requirements.filter((item) => !item.done).map((item) => item.label).join('; ')}.</p>
          )}
        </section>

        {vendor.status !== 'pending_kyc' && vendor.status !== 'rejected' && (
          <section className={styles.card}>
            <h2>Decisión</h2>
            {vendor.status !== 'suspended' && (
              <div className={styles.fields}>
                <div>
                  <label htmlFor="max_active_offers">Máximo de ofertas activas</label>
                  <input type="number" min="1" {...field('max_active_offers')} placeholder="Sin tope" />
                </div>
                <div>
                  <label htmlFor="max_offer_price">Precio máximo por carta (MXN)</label>
                  <input type="number" min="1" step="0.01" {...field('max_offer_price')} placeholder="Sin tope" />
                </div>
              </div>
            )}
            {vendor.status !== 'suspended' && (
              <>
                <label htmlFor="note">{vendor.status === 'active' ? 'Motivo para suspender' : 'Qué debe corregir, si pides cambios'} (lo verá el vendedor)</label>
                <textarea rows={3} maxLength={1000} {...field('note')} />
              </>
            )}
            {vendor.status === 'suspended' && <p>Motivo: {vendor.review_note}. Sus ofertas están ocultas y sus depósitos, detenidos.</p>}
            <div className={styles.actions}>
              {vendor.status === 'in_review' && button('approve', 'Aprobar')}
              {vendor.status === 'in_review' && button('reject', 'Pedir cambios', styles.danger)}
              {vendor.status === 'active' && button('limits', 'Guardar topes')}
              {vendor.status === 'active' && button('suspend', 'Suspender', styles.danger)}
              {vendor.status === 'suspended' && button('reinstate', 'Reactivar')}
            </div>
            {error && <p role="alert" className={styles.error}>{error}</p>}
          </section>
        )}

        <section className={styles.card}>
          <h2>Historial</h2>
          {reviews.length === 0 && <p>Sin movimientos.</p>}
          <ul>
            {reviews.map((item) => (
              <li key={item.id}>
                {formatDate(item.created_at)}: {REVIEW_ACTION_LABELS[item.action]}
                {item.actor_email && ` (${item.actor_email})`}{item.note && `. ${item.note}`}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </AdminLayout>
  );
}
