'use client';

import { useEffect, useState } from 'react';
import VendorLayout from '../../../components/vendor/VendorLayout/VendorLayout';
import { getAuthToken } from '../../../lib/auth-client';
import styles from '../vendor.module.css';

const EMPTY = {
  name: '',
  street: '',
  number: '',
  city: '',
  state: '',
  postal_code: '',
  phone: '',
  rfc: '',
  fiscal_name: ''
};

export default function VendorShipFromPage() {
  const [form, setForm] = useState(EMPTY);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    fetch('/api/vendor/profile', { headers: { Authorization: `Bearer ${getAuthToken()}` } })
      .then((r) => r.json())
      .then((data) => {
        if (data.vendor?.ship_from) setForm({ ...EMPTY, ...data.vendor.ship_from });
        if (data.vendor?.rfc) setForm((prev) => ({ ...prev, rfc: data.vendor.rfc }));
        if (data.vendor?.fiscal_name) setForm((prev) => ({ ...prev, fiscal_name: data.vendor.fiscal_name }));
      });
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setSaved(false);
    await fetch('/api/vendor/profile', {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${getAuthToken()}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        ship_from: form,
        rfc: form.rfc,
        fiscal_name: form.fiscal_name
      })
    });
    setSaved(true);
  }

  return (
    <VendorLayout>
      <section className={styles.page}>
        <h1>Dirección de origen</h1>
        <p>Obligatoria para cotizar envíos con envia.com y publicar ofertas.</p>
        <form className={styles.form} onSubmit={handleSubmit}>
          {['name', 'street', 'number', 'city', 'state', 'postal_code', 'phone', 'rfc', 'fiscal_name'].map((field) => (
            <div className={styles.field} key={field}>
              <label htmlFor={field}>{field}</label>
              <input id={field} value={form[field] || ''} onChange={(e) => setForm({ ...form, [field]: e.target.value })} required={field !== 'number'} />
            </div>
          ))}
          <div className={styles.actions}>
            <button type="submit" className={styles.button}>Guardar</button>
          </div>
          {saved && <div className={styles.success}>Dirección guardada.</div>}
        </form>
      </section>
    </VendorLayout>
  );
}
