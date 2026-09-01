'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import styles from './AdminSidebar.module.css';

const menuItems = [
  { id: 'dashboard', label: 'Dashboard', href: '/admin', exact: true },
  { id: 'vendors', label: 'Vendedores', href: '/admin/vendors' },
  { id: 'orders', label: 'Pedidos', href: '/admin/orders' },
  { id: 'sync', label: 'Sync e-commerce', href: '/admin/sync' },
  { id: 'disputes', label: 'Disputas', href: '/admin/disputes' }
];

export default function AdminSidebar({ isOpen, onToggle }) {
  const pathname = usePathname();

  return (
    <aside className={`${styles.sidebar} ${isOpen ? styles.open : ''}`}>
      <div className={styles.header}>
        <span className={styles.logo}>Dingerbites TCG Admin</span>
        <button type="button" className={styles.toggle} onClick={onToggle} aria-label="Toggle menu">☰</button>
      </div>
      <nav className={styles.nav}>
        {menuItems.map((item) => {
          const active = item.exact ? pathname === item.href : pathname.startsWith(item.href);
          return (
            <Link key={item.id} href={item.href} className={active ? styles.active : styles.link}>
              {item.label}
            </Link>
          );
        })}
      </nav>
      <Link href="/vendor" className={styles.vendorLink}>Ir a panel vendedor</Link>
    </aside>
  );
}
