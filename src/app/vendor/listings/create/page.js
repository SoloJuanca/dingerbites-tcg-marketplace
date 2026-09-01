'use client';

import { useState } from 'react';
import VendorLayout from '../../../../components/vendor/VendorLayout/VendorLayout';
import TcgProductSelector from '../../../../components/admin/TcgProductSelector/TcgProductSelector';
import { getAuthToken } from '../../../../lib/auth-client';
import styles from '../../vendor.module.css';

const CONDITIONS = ['NM', 'LP', 'MP', 'HP', 'DM', 'SEALED', 'OPENED'];
const FINISHES = [
  { value: 'normal', label: 'Normal' },
  { value: 'foil', label: 'Foil' },
  { value: 'reverse_holo', label: 'Reverse Holo' }
];

const INITIAL_FORM = {
  tcg_category_id: null,
  tcg_group_id: null,
  tcg_product_id: null,
  tcg_sub_type_name: null,
  name: '',
  images: [],
  price: '',
  stock_quantity: '1'
};

export default function VendorCreateListingPage() {
  const [formData, setFormData] = useState(INITIAL_FORM);
  const [condition, setCondition] = useState('NM');
  const [finish, setFinish] = useState('normal');
  const [language, setLanguage] = useState('EN');
  const [price, setPrice] = useState('');
  const [message, setMessage] = useState('');

  function handleSelect(patch) {
    setFormData((prev) => ({ ...prev, ...patch }));
    if (patch.price) setPrice(String(patch.price));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!formData.tcg_product_id) {
      setMessage('Selecciona una carta');
      return;
    }

    const imageUrl = formData.images?.[0]?.url || null;
    const res = await fetch('/api/vendor/offers', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${getAuthToken()}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        tcg_product_id: formData.tcg_product_id,
        tcg_category_id: formData.tcg_category_id,
        tcg_group_id: formData.tcg_group_id,
        name: formData.name,
        image_url: imageUrl,
        condition,
        finish,
        language,
        price: price ? Number(price) : undefined,
        stock_quantity: Number(formData.stock_quantity || 1)
      })
    });

    const data = await res.json();
    if (!res.ok) {
      setMessage(data.error || 'Error al publicar');
      return;
    }
    setMessage('Oferta publicada correctamente');
  }

  return (
    <VendorLayout>
      <section className={styles.page}>
        <h1>Publicar carta TCG</h1>
        <TcgProductSelector formData={formData} onSelect={handleSelect} />
        {formData.tcg_product_id && (
          <form className={styles.form} onSubmit={handleSubmit}>
            <p><strong>{formData.name}</strong></p>
            <div className={styles.field}>
              <label htmlFor="condition">Condición</label>
              <select id="condition" value={condition} onChange={(e) => setCondition(e.target.value)}>
                {CONDITIONS.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div className={styles.field}>
              <label htmlFor="finish">Acabado</label>
              <select id="finish" value={finish} onChange={(e) => setFinish(e.target.value)}>
                {FINISHES.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
              </select>
            </div>
            <div className={styles.field}>
              <label htmlFor="language">Idioma</label>
              <input id="language" value={language} onChange={(e) => setLanguage(e.target.value)} />
            </div>
            <div className={styles.field}>
              <label htmlFor="price">Precio MXN (opcional, usa market)</label>
              <input id="price" type="number" min="1" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} />
            </div>
            <button type="submit" className={styles.button}>Publicar oferta</button>
            {message && <div className={message.includes('correctamente') ? styles.success : styles.alert}>{message}</div>}
          </form>
        )}
      </section>
    </VendorLayout>
  );
}
