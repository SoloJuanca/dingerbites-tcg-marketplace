'use client';

import { useState, useEffect } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import toast from 'react-hot-toast';
import { useAuth } from '../../lib/AuthContext';
import { useWishlist } from '../../lib/WishlistContext';
import { trackSelectItem } from '../../lib/analytics';
import { ConditionBadge, LanguageBadge, RarityBadge } from '../CardBadges/CardBadges';
import Icon from '../Icon/Icon';
import styles from './ProductCard.module.css';

export default function ProductCard({ product }) {
  const { user, apiRequest, isAuthenticated } = useAuth();
  const { isInWishlist, addToWishlistWithSync, removeFromWishlistWithSync } = useWishlist();
  const [isWishlistToggling, setIsWishlistToggling] = useState(false);
  const [imageSrc, setImageSrc] = useState(product.image || '');
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageSrc(product.image || '');
    setImageFailed(false);
  }, [product.id, product.image]);

  const formatPrice = (price) =>
    new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(price);

  const displayPrice = Number(product.price) || 0;
  const isOutOfStock = Number(product.stock_quantity || 0) <= 0;

  const handleSelectItem = () => {
    trackSelectItem({
      id: product.id,
      name: product.name,
      price: displayPrice,
      category_id: product.category_id,
      category_name: product.category_name
    });
  };

  const handleWishlistToggle = async () => {
    if (!isAuthenticated) {
      toast.error('Inicia sesión para agregar productos a tu lista de deseos');
      return;
    }

    setIsWishlistToggling(true);
    
    const productInWishlist = isInWishlist(product.id);
    
    try {
      if (productInWishlist) {
        const result = await removeFromWishlistWithSync(product.id, user, apiRequest);
        if (result.success) {
          toast.success('Producto removido de tu lista de deseos');
        } else {
          toast.error(result.error || 'Error al remover de la lista de deseos');
        }
      } else {
        const result = await addToWishlistWithSync({
          id: product.id,
          slug: product.slug,
          name: product.name,
          price: displayPrice,
          image: product.image,
          stock_quantity: product.stock_quantity
        }, user, apiRequest);
        if (result.success) {
          toast.success('Producto agregado a tu lista de deseos');
        } else {
          toast.error(result.error || 'Error al agregar a la lista de deseos');
        }
      }
    } catch (error) {
      toast.error('Error inesperado. Intenta nuevamente.');
    }
    
    setIsWishlistToggling(false);
  };

  return (
    <div className={styles.card}>
      <div className={styles.imageContainer}>
        <Link href={`/cards/${product.slug}`} className={styles.imageWrapper} onClick={handleSelectItem}>
          {imageFailed || !imageSrc ? (
            <div className={styles.imagePlaceholder} aria-hidden>
              <Icon name="image" size={40} />
            </div>
          ) : (
            <Image
              src={imageSrc}
              alt={product.name}
              width={280}
              height={200}
              className={styles.image}
              onError={() => setImageFailed(true)}
            />
          )}
        </Link>
        <button 
          className={`${styles.wishlistBtn} ${isInWishlist(product.id) ? styles.wishlistActive : ''}`}
          onClick={handleWishlistToggle}
          disabled={isWishlistToggling}
          title={isInWishlist(product.id) ? 'Remover de lista de deseos' : 'Agregar a lista de deseos'}
        >
          <Icon 
            name={isInWishlist(product.id) ? 'favorite' : 'favorite_border'} 
            size={20} 
          />
        </button>
      </div>
      <div className={styles.content}>
        <Link href={`/cards/${product.slug}`} className={styles.nameLink} onClick={handleSelectItem}>
          <h3 className={styles.name}>{product.name}</h3>
        </Link>
        <p className={styles.set}>{[product.tcg_group_name, product.collector_number].filter(Boolean).join(' · ')}</p>
        <div className={styles.badges}>
          <RarityBadge rarity={product.rarity} categoryId={product.tcg_category_id} />
          {product.conditions?.map((code) => <ConditionBadge key={code} code={code} isCompact />)}
          {product.languages?.map((code) => <LanguageBadge key={code} code={code} />)}
        </div>
        <div className={styles.footer}>
          <span className={styles.price}>
            {isOutOfStock ? 'Sin ofertas' : `Desde ${formatPrice(displayPrice)}`}
          </span>
          <Link href={`/cards/${product.slug}`} className={styles.addBtn} onClick={handleSelectItem}>
            {isOutOfStock ? 'Ver carta' : 'Ver ofertas'}
          </Link>
        </div>
      </div>
    </div>
  );
} 