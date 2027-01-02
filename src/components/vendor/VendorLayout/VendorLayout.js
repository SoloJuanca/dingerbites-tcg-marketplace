'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '../../../lib/AuthContext';
import styles from './VendorLayout.module.css';

const MENU = [
  { href: '/vendor', label: 'Dashboard', exact: true },
  { href: '/vendor/onboarding', label: 'Mi solicitud' },
  { href: '/vendor/ship-from', label: 'Dirección origen' },
  { href: '/vendor/listings/create', label: 'Publicar carta' },
  { href: '/vendor/listings', label: 'Mis ofertas' },
  { href: '/vendor/orders', label: 'Pedidos' },
  { href: '/vendor/payouts', label: 'Pagos' }
];

export default function VendorLayout({ children }) {
  const { user, isLoading: loading, isAuthenticated } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!loading && !isAuthenticated) router.replace('/auth/login?redirect=/vendor');
    if (!loading && user && user.role !== 'vendor' && user.role !== 'admin' && user.role !== 'superadmin') {
      router.replace('/vender');
    }
  }, [loading, isAuthenticated, user, router]);

  if (loading || !isAuthenticated) {
    return <div className={styles.loading}>Cargando panel de vendedor...</div>;
  }

  return (
    <div className={styles.shell}>
      <aside className={styles.sidebar}>
        <div className={styles.brand}>Dingerbites TCG</div>
        <p className={styles.subtitle}>Panel de vendedor</p>
        <nav className={styles.nav}>
          {MENU.map((item) => {
            const active = item.exact ? pathname === item.href : pathname.startsWith(item.href);
            return (
              <Link key={item.href} href={item.href} className={active ? styles.active : styles.link}>
                {item.label}
              </Link>
            );
          })}
        </nav>
        <Link href="/" className={styles.back}>← Volver a la tienda</Link>
      </aside>
      <main className={styles.main}>{children}</main>
    </div>
  );
}
