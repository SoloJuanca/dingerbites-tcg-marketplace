'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useCart } from '../../lib/CartContext';
import styles from './CardProductPage.module.css';

function formatPrice(value) {
  return new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(Number(value || 0));
}

export default function CardProductPage({ card }) {
  const { addToCart } = useCart();
  const [quantities, setQuantities] = useState({});

  const platformOffers = (card.offers || []).filter((o) => o.is_platform);
  const vendorOffers = (card.offers || []).filter((o) => !o.is_platform);

  function handleAdd(offer) {
    const qty = Math.max(1, Number(quantities[offer.id] || 1));
    addToCart({
      id: offer.id,
      offer_id: offer.id,
      card_id: card.id,
      tcg_product_id: card.tcg_product_id,
      slug: card.slug,
      name: card.name,
      image: card.image_url,
      price: offer.price,
      quantity: qty,
      quantityToAdd: qty,
      vendor_name: offer.vendor_name,
      condition: offer.condition,
      finish: offer.finish,
      stock_quantity: offer.stock_quantity - offer.reserved_quantity
    });
  }

  function renderOffer(offer, highlight = false) {
    const available = offer.stock_quantity - offer.reserved_quantity;
    return (
      <article key={offer.id} className={highlight ? styles.offerPrimary : styles.offer}>
        <div>
          <strong>{offer.vendor_name}</strong>
          <p>{offer.condition} · {offer.finish} · {offer.language}</p>
          <p>Disponible: {available}</p>
        </div>
        <div className={styles.offerActions}>
          <strong>{formatPrice(offer.price)}</strong>
          <input
            type="number"
            min="1"
            max={available}
            value={quantities[offer.id] || 1}
            onChange={(e) => setQuantities({ ...quantities, [offer.id]: e.target.value })}
            aria-label="Cantidad"
          />
          <button type="button" className={styles.button} onClick={() => handleAdd(offer)} disabled={available <= 0}>
            Agregar
          </button>
        </div>
      </article>
    );
  }

  return (
    <main className={styles.page}>
      <div className={styles.hero}>
        <div className={styles.imageWrap}>
          {card.image_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={card.image_url} alt={card.name} className={styles.image} />
          ) : (
            <div className={styles.placeholder}>Sin imagen</div>
          )}
        </div>
        <div>
          <p className={styles.set}>{card.tcg_group_name}</p>
          <h1>{card.name}</h1>
          <p className={styles.meta}>{card.tcg_category_name}</p>
          <Link href="/catalog" className={styles.back}>← Volver al catálogo</Link>
        </div>
      </div>

      <section className={styles.offersSection}>
        <h2>Ofertas disponibles</h2>
        <p className={styles.note}>Dingerbites primero, luego otros vendedores por precio.</p>
        {platformOffers.map((offer) => renderOffer(offer, true))}
        {vendorOffers.map((offer) => renderOffer(offer))}
        {(!card.offers || card.offers.length === 0) && (
          <p>No hay stock disponible en este momento.</p>
        )}
      </section>
    </main>
  );
}
