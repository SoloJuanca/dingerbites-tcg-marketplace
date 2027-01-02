'use client';

import { useEffect, useState } from 'react';
import VendorLayout from '../../../components/vendor/VendorLayout/VendorLayout';
import { ConditionBadge, LanguageBadge } from '../../../components/CardBadges/CardBadges';
import { getAuthToken } from '../../../lib/auth-client';
import styles from '../vendor.module.css';

export default function VendorListingsPage() {
  const [offers, setOffers] = useState([]);

  useEffect(() => {
    fetch('/api/vendor/offers', { headers: { Authorization: `Bearer ${getAuthToken()}` } })
      .then((r) => r.json())
      .then((data) => setOffers(data.offers || []));
  }, []);

  return (
    <VendorLayout>
      <section className={styles.page}>
        <h1>Mis ofertas</h1>
        <div className={styles.list}>
          {offers.map((offer) => (
            <article key={offer.id} className={styles.listItem}>
              <div>
                <strong>{offer.card_name}</strong>
                <p className={styles.badges}>
                  <ConditionBadge code={offer.condition} />
                  <LanguageBadge code={offer.language} />
                  {offer.printing} · Stock: {offer.stock_quantity}
                </p>
              </div>
              <strong>${Number(offer.price).toFixed(2)} MXN</strong>
            </article>
          ))}
          {offers.length === 0 && <p>No tienes ofertas publicadas.</p>}
        </div>
      </section>
    </VendorLayout>
  );
}
