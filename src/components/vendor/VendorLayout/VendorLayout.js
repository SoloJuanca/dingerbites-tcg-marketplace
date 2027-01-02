'use client';

import { useEffect, useRef } from 'react';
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
  const nav = useRef(null);

  // On a phone the menu slides sideways: bring the current page into view.
  useEffect(() => {
    const link = nav.current?.querySelector('[aria-current]');
    if (link) nav.current.scrollLeft = link.offsetLeft - (nav.current.clientWidth - link.offsetWidth) / 2;
  }, [pathname, loading]);

  useEffect(() => {
    if (!loading && !isAuthenticated) router.replace('/auth/login?redirect=/vendor');
    if (!loading && user && user.role !== 'vendor' && user.role !== 'admin' && user.role !== 'superadmin') {
      router.replace('/vender');
    }
  }, [loading, isAuthenticated, user, router]);

  // The longest match: /vendor/listings/create is also inside /vendor/listings.
  const current = MENU.filter((item) => (item.exact ? pathname === item.href : pathname.startsWith(item.href)))
    .sort((a, b) => b.href.length - a.href.length)[0];

  if (loading || !isAuthenticated) {
    return <div className={styles.loading}>Cargando panel de vendedor...</div>;
  }

  return (
    <div className={styles.shell}>
      <aside className={styles.sidebar}>
        <div className={styles.brand}>Dingerbites TCG</div>
        <p className={styles.subtitle}>Panel de vendedor</p>
        <nav ref={nav} className={styles.nav}>
          {MENU.map((item) => {
            const active = item === current;
            return (
              <Link key={item.href} href={item.href} aria-current={active ? 'page' : undefined} className={active ? styles.active : styles.link}>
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
