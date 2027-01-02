'use client';

import { useEffect, useState } from 'react';
import VendorLayout from '../../../components/vendor/VendorLayout/VendorLayout';
import { useAuth } from '../../../lib/AuthContext';
import styles from '../vendor.module.css';

const FIELDS = [
  ['name', 'Nombre de quien envía', 'name'],
  ['street', 'Calle', 'address-line1'],
  ['number', 'Número', 'off'],
  ['city', 'Ciudad', 'address-level2'],
  ['state', 'Estado', 'address-level1'],
  ['postal_code', 'Código postal', 'postal-code'],
  ['phone', 'Teléfono', 'tel']
];
const EMPTY = Object.fromEntries(FIELDS.map(([key]) => [key, '']));

export default function VendorShipFromPage() {
  const { apiRequest, isAuthenticated } = useAuth();
  const [form, setForm] = useState(EMPTY);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    if (!isAuthenticated) return;
    apiRequest('/api/vendor/profile')
      .then((response) => response.json())
      .then((data) => setForm({ ...EMPTY, ...data.vendor?.ship_from }))
      .catch(() => setNotice({ isError: true, text: 'No se pudo cargar tu dirección' }));
  }, [isAuthenticated]);

  async function handleSubmit(event) {
    event.preventDefault();
    setNotice(null);
    try {
      const response = await apiRequest('/api/vendor/profile', {
        method: 'PATCH',
        body: JSON.stringify({ ship_from: form })
      });
      if (!response.ok) throw new Error((await response.json()).error);
      setNotice({ text: 'Dirección guardada.' });
    } catch (error) {
      setNotice({ isError: true, text: error.message || 'No se pudo guardar' });
    }
  }

  return (
    <VendorLayout>
      <section className={styles.page}>
        <h1>Dirección de origen</h1>
        <p>Desde aquí salen tus paquetes. Se usa para cotizar los envíos.</p>
        <form className={styles.form} onSubmit={handleSubmit}>
          {FIELDS.map(([key, label, autoComplete]) => (
            <div className={styles.field} key={key}>
              <label htmlFor={key}>{label}</label>
              <input
                id={key}
                value={form[key]}
                autoComplete={autoComplete}
                onChange={(event) => setForm({ ...form, [key]: event.target.value })}
                required={key !== 'number'}
              />
            </div>
          ))}
          <div className={styles.actions}>
            <button type="submit" className={styles.button}>Guardar</button>
          </div>
          {notice && (
            <div role={notice.isError ? 'alert' : 'status'} className={notice.isError ? styles.alert : styles.success}>{notice.text}</div>
          )}
        </form>
      </section>
    </VendorLayout>
  );
}
