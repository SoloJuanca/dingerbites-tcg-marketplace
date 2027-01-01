'use client';

import { useState } from 'react';
import VendorLayout from '../../../../components/vendor/VendorLayout/VendorLayout';
import TcgProductSelector from '../../../../components/admin/TcgProductSelector/TcgProductSelector';
import { getAuthToken } from '../../../../lib/auth-client';
import styles from '../../vendor.module.css';

const CONDITIONS = ['NM', 'LP', 'MP', 'HP', 'DM', 'SEALED', 'OPENED'];
const formatPrice = (value) => value.toLocaleString('es-MX', { style: 'currency', currency: 'MXN' });

export default function VendorCreateListingPage() {
  const [card, setCard] = useState(null);
  const [printing, setPrinting] = useState('Normal');
  const [condition, setCondition] = useState('NM');
  const [language, setLanguage] = useState('EN');
  const [price, setPrice] = useState('');
  const [stock, setStock] = useState('1');
  const [notice, setNotice] = useState(null);

  const printings = card?.printings || [];
  const selected = printings.find((item) => item.printing === printing);

  function choosePrinting(name, list = printings) {
    setPrinting(name);
    setPrice(String(list.find((item) => item.printing === name)?.suggested_mxn ?? ''));
  }

  function chooseCard(next) {
    setCard(next);
    setNotice(null);
    choosePrinting(next?.printings[0]?.printing || 'Normal', next?.printings || []);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setNotice(null);
    try {
      const response = await fetch('/api/vendor/offers', {
        method: 'POST',
        headers: { Authorization: `Bearer ${getAuthToken()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tcg_product_id: card.tcg_product_id,
          printing,
          condition,
          language,
          price: Number(price),
          stock_quantity: Number(stock)
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setNotice({ text: 'Oferta publicada correctamente' });
    } catch (error) {
      setNotice({ text: error.message || 'Error al publicar', isError: true });
    }
  }

  return (
    <VendorLayout>
      <section className={styles.page}>
        <h1>Publicar carta TCG</h1>
        <TcgProductSelector onSelect={chooseCard} />
        {card && (
          <form className={styles.form} onSubmit={handleSubmit}>
            <p><strong>{card.name}</strong></p>
            <div className={styles.field}>
              <label htmlFor="printing">Versión</label>
              <select id="printing" value={printing} onChange={(e) => choosePrinting(e.target.value)}>
                {(printings.length > 0 ? printings.map((item) => item.printing) : ['Normal']).map((name) => (
                  <option key={name} value={name}>{name}</option>
                ))}
              </select>
            </div>
            <div className={styles.field}>
              <label htmlFor="condition">Condición</label>
              <select id="condition" value={condition} onChange={(e) => setCondition(e.target.value)}>
                {CONDITIONS.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div className={styles.field}>
              <label htmlFor="language">Idioma</label>
              <input id="language" value={language} required onChange={(e) => setLanguage(e.target.value)} />
            </div>
            <div className={styles.field}>
              <label htmlFor="stock">Cantidad</label>
              <input id="stock" type="number" min="1" step="1" required value={stock} onChange={(e) => setStock(e.target.value)} />
            </div>
            <div className={styles.field}>
              <label htmlFor="price">Precio en pesos</label>
              <input id="price" type="number" min="1" step="0.01" required value={price} onChange={(e) => setPrice(e.target.value)} />
              <small>
                {selected?.market_mxn
                  ? `Precio de mercado en TCGplayer: ${formatPrice(selected.market_mxn)}. Ajústalo según la condición y el idioma de tu carta.`
                  : 'TCGplayer no tiene precio de mercado para esta versión. Escribe el tuyo.'}
              </small>
            </div>
            <button type="submit" className={styles.button}>Publicar oferta</button>
            {notice && <div role="status" className={notice.isError ? styles.alert : styles.success}>{notice.text}</div>}
          </form>
        )}
      </section>
    </VendorLayout>
  );
}
