'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import styles from './AdminSidebar.module.css';

const menuItems = [
  { id: 'dashboard', label: 'Dashboard', href: '/admin', exact: true },
  { id: 'vendors', label: 'Vendedores', href: '/admin/vendors' },
  { id: 'catalog', label: 'Catálogo y precios', href: '/admin/catalog' },
  { id: 'orders', label: 'Pedidos', href: '/admin/orders' },
  { id: 'payouts', label: 'Pagos y reembolsos', href: '/admin/payouts' },
  { id: 'decks', label: 'Decks', href: '/admin/decks' },
  { id: 'sync', label: 'Sync e-commerce', href: '/admin/sync' },
  { id: 'disputes', label: 'Reclamos', href: '/admin/disputes' },
  { id: 'users', label: 'Usuarios', href: '/admin/users' },
  { id: 'partners', label: 'Partners', href: '/admin/partners' },
  { id: 'questions', label: 'Preguntas', href: '/admin/questions' },
  { id: 'reviews', label: 'Reseñas', href: '/admin/reviews' },
  { id: 'coupons', label: 'Cupones', href: '/admin/coupons' },
  { id: 'banners', label: 'Banners', href: '/admin/banners' }
];

export default function AdminSidebar({ isOpen, onToggle }) {
  const pathname = usePathname();

  return (
    <aside className={`${styles.sidebar} ${isOpen ? styles.open : ''}`}>
      <div className={styles.sidebarHeader}>
        <span className={styles.logoText}>Dingerbites TCG</span>
        <button type="button" className={styles.closeButton} onClick={onToggle} aria-label="Cerrar menú">✕</button>
      </div>
      <nav className={styles.navigation}>
        {menuItems.map((item) => {
          const active = item.exact ? pathname === item.href : pathname.startsWith(item.href);
          return (
            <Link key={item.id} href={item.href} className={`${styles.menuLink} ${active ? styles.active : ''}`}>
              {item.label}
            </Link>
          );
        })}
      </nav>
      <div className={styles.sidebarFooter}>
        <Link href="/vendor" className={styles.menuLink}>Ir a panel vendedor</Link>
      </div>
    </aside>
  );
}
