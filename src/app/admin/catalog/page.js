'use client';

import { useEffect, useRef, useState } from 'react';
import AdminLayout from '../../../components/admin/AdminLayout/AdminLayout';
import { useAuth } from '../../../lib/AuthContext';
import styles from '../vendors/vendors.module.css';

const formatDate = (value) =>
  value ? new Date(value).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' }) : 'Sin importar';

export default function AdminCatalogPage() {
  const { apiRequest, isAuthenticated } = useAuth();
  const [status, setStatus] = useState(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const isOpen = useRef(true);

  async function send(method, payload) {
    const response = await apiRequest('/api/admin/catalog', {
      method,
      ...(payload && { body: JSON.stringify(payload) })
    });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error);
    return body;
  }

  useEffect(() => {
    isOpen.current = true;
    if (isAuthenticated) send('GET').then(setStatus).catch((loadError) => setError(loadError.message));
    return () => { isOpen.current = false; };
  }, [isAuthenticated]);

  async function toggleGame(game) {
    setError('');
    try {
      setStatus(await send('PATCH', { category_id: game.category_id, is_enabled: !game.is_enabled }));
    } catch (saveError) {
      setError(saveError.message);
    }
  }

  async function syncCatalog() {
    setIsSyncing(true);
    setError('');
    setMessage('');
    try {
      let body;
      do {
        body = await send('POST');
        setStatus(body.status);
      } while (!body.result.is_finished && isOpen.current);
      setMessage(
        [
          body.status.pending_sets > 0
            ? `Terminó, pero ${body.status.pending_sets} sets fallaron. Se intentan otra vez en unas horas.`
            : 'Catálogo actualizado.',
          body.result.exchange_rate_error && 'El tipo de cambio no respondió y sigue el último guardado.'
        ].filter(Boolean).join(' ')
      );
    } catch (syncError) {
      setError(syncError.message || 'No se pudo actualizar el catálogo');
    } finally {
      setIsSyncing(false);
    }
  }

  const rate = status?.exchange_rate;

  return (
    <AdminLayout title="Catálogo y precios">
      <div className={styles.page}>
        {error && <p role="alert" className={styles.error}>{error}</p>}
        {!status && !error && <p>Cargando catálogo...</p>}
        {status && (
          <>
            <section className={styles.card}>
              <h2>Actualización diaria</h2>
              <p>Las cartas y sus precios vienen de TCGplayer, en dólares, y se actualizan solos cada día.</p>
              <dl className={styles.data}>
                <div><dt>Precios publicados</dt><dd>{formatDate(status.version)}</dd></div>
                <div><dt>Sets pendientes</dt><dd>{status.pending_sets}</dd></div>
                <div>
                  <dt>Dólar</dt>
                  <dd>{rate.rate ? `$${rate.rate.toFixed(2)} MXN (${rate.day || 'valor fijo'})` : 'Sin dato'}</dd>
                </div>
              </dl>
              <div className={styles.actions} style={{ marginTop: 24 }}>
                <button type="button" className={styles.button} onClick={syncCatalog} disabled={isSyncing}>
                  {isSyncing ? 'Actualizando...' : 'Actualizar ahora'}
                </button>
                <span role="status">
                  {isSyncing ? 'Deja esta página abierta. La primera vez tarda varios minutos.' : message}
                </span>
              </div>
            </section>

            <div className={styles.tableWrapper}>
              <table className={styles.table}>
                <thead>
                  <tr><th>Juego</th><th>Sets importados</th><th>Última actualización</th><th>Estado</th></tr>
                </thead>
                <tbody>
                  {status.games.map((game) => (
                    <tr key={game.category_id}>
                      <td>{game.name}</td>
                      <td>
                        {game.imported_sets} de {game.sets}
                        {game.failed_sets > 0 && ` (${game.failed_sets} con error)`}
                      </td>
                      <td>{formatDate(game.updated_at)}</td>
                      <td>
                        <button
                          type="button"
                          className={game.is_enabled ? styles.tabActive : styles.tab}
                          aria-pressed={game.is_enabled}
                          aria-label={`${game.name}: ${game.is_enabled ? 'activo' : 'apagado'}`}
                          disabled={isSyncing}
                          onClick={() => toggleGame(game)}
                        >
                          {game.is_enabled ? 'Activo' : 'Apagado'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </AdminLayout>
  );
}
