'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import AdminLayout from '../../../components/admin/AdminLayout/AdminLayout';
import { useAuth } from '../../../lib/AuthContext';
import { VENDOR_STATUSES } from '../../../lib/vendorStatus';
import styles from './vendors.module.css';

const formatDate = (value) => (value ? new Date(value).toLocaleDateString('es-MX', { dateStyle: 'medium' }) : 'Sin enviar');

export default function AdminVendorsPage() {
  const { apiRequest, isAuthenticated } = useAuth();
  const [filters, setFilters] = useState({ status: 'in_review', page: 1 });
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isAuthenticated) return undefined;
    let isCurrent = true;
    setError('');
    apiRequest(`/api/admin/vendors?${new URLSearchParams(filters)}`)
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error);
        if (isCurrent) setData(body);
      })
      .catch((loadError) => isCurrent && setError(loadError.message || 'No se pudieron cargar los vendedores'));
    return () => { isCurrent = false; };
  }, [filters, isAuthenticated]);

  return (
    <AdminLayout title="Vendedores">
      <div className={styles.page}>
        <div className={styles.tabs}>
          {Object.entries(VENDOR_STATUSES).map(([status, { label }]) => (
            <button
              key={status}
              type="button"
              aria-pressed={filters.status === status}
              className={filters.status === status ? styles.tabActive : styles.tab}
              onClick={() => setFilters({ status, page: 1 })}
            >
              {label} ({data?.counts[status] || 0})
            </button>
          ))}
        </div>

        {error && <p role="alert" className={styles.error}>{error}</p>}
        {!data && !error && <p>Cargando vendedores...</p>}
        {data?.vendors.length === 0 && <p className={styles.card}>No hay vendedores en este estado.</p>}
        {data?.vendors.length > 0 && (
          <div className={styles.tableWrapper}>
            <table className={styles.table}>
              <thead>
                <tr><th>Tienda</th><th>Correo</th><th>Enviada</th><th>Stripe</th><th>Ofertas</th></tr>
              </thead>
              <tbody>
                {data.vendors.map((vendor) => (
                  <tr key={vendor.id}>
                    <td><Link href={`/admin/vendors/${vendor.id}`}>{vendor.display_name}</Link></td>
                    <td>{vendor.email}</td>
                    <td>{formatDate(vendor.submitted_at)}</td>
                    <td>{vendor.charges_enabled ? 'Cobros habilitados' : 'Pendiente'}</td>
                    <td>{vendor.active_offers}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data?.pagination.totalPages > 1 && (
          <div className={styles.actions}>
            <button type="button" className={styles.tab} disabled={filters.page <= 1} onClick={() => setFilters({ ...filters, page: filters.page - 1 })}>Anterior</button>
            <span>Página {filters.page} de {data.pagination.totalPages}</span>
            <button type="button" className={styles.tab} disabled={filters.page >= data.pagination.totalPages} onClick={() => setFilters({ ...filters, page: filters.page + 1 })}>Siguiente</button>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}
