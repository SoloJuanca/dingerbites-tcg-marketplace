'use client';

import { useState } from 'react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import { useCart } from '../../lib/CartContext';
import { useAuth } from '../../lib/AuthContext';
import ProductQuestions from '../ProductQuestions/ProductQuestions';
import ProductReviews from '../ProductReviews/ProductReviews';
import styles from './CardProductPage.module.css';

function formatPrice(value) {
  return new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(Number(value || 0));
}

const formatDate = (value, options) => new Date(value).toLocaleString('es-MX', { dateStyle: 'medium', ...options });

function MarketPrices({ card }) {
  const prices = card.printings.filter((item) => item.market_usd !== null);
  if (prices.length === 0) return null;
  const updatedAt = formatDate(prices[0].source_updated_at, { timeStyle: 'short', timeZone: 'America/Mexico_City' });
  return (
    <section className={styles.market} aria-label="Precio de mercado">
      <h2>Precio de mercado</h2>
      <dl>
        {prices.map((item) => (
          <div key={item.printing}>
            <dt>{item.printing}</dt>
            <dd>{item.market_mxn === null ? `US$${item.market_usd.toFixed(2)}` : formatPrice(item.market_mxn)}</dd>
          </div>
        ))}
      </dl>
      <p className={styles.note}>
        Fuente: <a href={`https://www.tcgplayer.com/product/${card.tcg_product_id}`} target="_blank" rel="noopener noreferrer">TCGplayer</a>,
        actualizado el {updatedAt} (hora del centro de México).
        {card.exchange_rate && ` Convertido a $${card.exchange_rate.toFixed(2)} MXN por dólar.`} Es una referencia;
        cada vendedor fija su precio.
      </p>
    </section>
  );
}

export default function CardProductPage({ card }) {
  const { addToCartWithSync } = useCart();
  const { user, apiRequest } = useAuth();
  const [quantities, setQuantities] = useState({});

  const platformOffers = (card.offers || []).filter((o) => o.is_platform);
  const vendorOffers = (card.offers || []).filter((o) => !o.is_platform);

  async function handleAdd(offer) {
    const qty = Math.max(1, Math.floor(Number(quantities[offer.id])) || 1);
    const item = {
      id: offer.id,
      offer_id: offer.id,
      card_id: card.id,
      tcg_product_id: card.tcg_product_id,
      slug: card.slug,
      name: card.name,
      image: card.image_url,
      price: offer.price,
      vendor_name: offer.vendor_name,
      condition: offer.condition,
      printing: offer.printing,
      stock_quantity: offer.stock_quantity - offer.reserved_quantity
    };
    try {
      await addToCartWithSync(item, user, apiRequest, qty);
      toast.success('Carta agregada al carrito');
    } catch (error) {
      toast.error(error.message || 'No se pudo agregar al carrito');
    }
  }

  async function handleStockAlert() {
    if (!user) {
      toast.error('Inicia sesión para que te avisemos');
      return;
    }
    const response = await apiRequest('/api/users/stock-alerts', {
      method: 'POST',
      body: JSON.stringify({ productId: card.id })
    });
    if (response.ok) toast.success('Te avisaremos cuando haya ofertas');
    else toast.error('No se pudo crear el recordatorio');
  }

  function renderOffer(offer, highlight = false) {
    const available = offer.stock_quantity - offer.reserved_quantity;
    return (
      <article key={offer.id} className={highlight ? styles.offerPrimary : styles.offer}>
        <div>
          <strong>{offer.vendor_name}</strong>
          <p>{offer.condition} · {offer.printing} · {offer.language}</p>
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
          <p className={styles.meta}>
            {[card.tcg_category_name, card.collector_number, card.rarity].filter(Boolean).join(' · ')}
          </p>
          <MarketPrices card={card} />
          <Link href="/catalog" className={styles.back}>← Volver al catálogo</Link>
        </div>
      </div>

      <section className={styles.offersSection}>
        <h2>Ofertas disponibles</h2>
        <p className={styles.note}>Dingerbites primero, luego otros vendedores por precio.</p>
        {platformOffers.map((offer) => renderOffer(offer, true))}
        {vendorOffers.map((offer) => renderOffer(offer))}
        {(!card.offers || card.offers.length === 0) && (
          <div>
            <p>No hay stock disponible en este momento.</p>
            <button type="button" className={styles.button} onClick={handleStockAlert}>
              Avísame cuando haya
            </button>
          </div>
        )}
      </section>

      <ProductReviews productId={card.id} />
      <ProductQuestions cardSlug={card.slug} />
    </main>
  );
}
