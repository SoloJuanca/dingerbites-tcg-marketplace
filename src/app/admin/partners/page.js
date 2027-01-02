'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import AdminLayout from '../../../components/admin/AdminLayout/AdminLayout';
import { useAuth } from '../../../lib/AuthContext';
import styles from '../vendors/vendors.module.css';

const KINDS = { blog: 'Blog', video: 'Video', deck: 'Deck' };
const formatDate = (value) => new Date(value).toLocaleDateString('es-MX', { dateStyle: 'medium' });

export default function AdminPartnersPage() {
  const { apiRequest, isAuthenticated } = useAuth();
  const [data, setData] = useState(null);
  const [form, setForm] = useState({ email: '', display_name: '' });
  const [invited, setInvited] = useState(null); // the last invitation, with its link
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  /** Sends a request and returns the answer. Throws the message of the server. */
  const request = useCallback(async (path = '', method = 'GET', body = null) => {
    const response = await apiRequest(`/api/admin/partners${path}`, { method, ...(body && { body: JSON.stringify(body) }) });
    const answer = await response.json();
    if (!response.ok) throw new Error(answer.error);
    return answer;
  }, [apiRequest]);

  async function load() {
    try {
      setData(await request());
    } catch (loadError) {
      toast.error(loadError.message || 'No se pudieron cargar los partners');
    }
  }

  useEffect(() => {
    if (isAuthenticated) load();
  }, [isAuthenticated]);

  async function invite(invitation) {
    setIsSaving(true);
    setError('');
    try {
      const answer = await request('', 'POST', invitation);
      setInvited(answer);
      setForm({ email: '', display_name: '' });
      await load();
    } catch (inviteError) {
      setInvited(null);
      setError(inviteError.message || 'No se pudo crear la invitación');
    } finally {
      setIsSaving(false);
    }
  }

  async function change(path, method, body) {
    try {
      await request(path, method, body);
      await load();
    } catch (changeError) {
      toast.error(changeError.message || 'No se pudo guardar el cambio');
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(invited.link);
      toast.success('Enlace copiado');
    } catch {
      toast.error('No se pudo copiar. Selecciona el enlace y cópialo.');
    }
  }

  function cancel(invitation) {
    if (!window.confirm(`¿Cancelar la invitación de ${invitation.email}? Su enlace dejará de funcionar.`)) return;
    if (invited?.invitation.id === invitation.id) setInvited(null);
    change(`/invitations/${invitation.id}`, 'DELETE');
  }

  return (
    <AdminLayout title="Partners">
      <div className={styles.page}>
        <form className={styles.card} onSubmit={(event) => { event.preventDefault(); invite(form); }}>
          <h2>Invitar a un partner</h2>
          <label htmlFor="partner-email">Correo</label>
          <input id="partner-email" type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} maxLength={254} required />
          <label htmlFor="partner-name">Nombre público</label>
          <input id="partner-name" value={form.display_name} onChange={(event) => setForm({ ...form, display_name: event.target.value })} maxLength={60} required />
          <p>Si el correo ya tiene cuenta, se usará esa. Si no, podrá crearla al aceptar. El nombre define la dirección de su página.</p>
          {error && <p role="alert" className={styles.error}>{error}</p>}
          <div className={styles.actions} style={{ marginTop: 16 }}>
            <button type="submit" className={styles.button} disabled={isSaving}>{isSaving ? 'Invitando...' : 'Invitar'}</button>
          </div>
        </form>

        {invited && (
          <section className={styles.card} role="status">
            <h2>Invitación para {invited.invitation.email}</h2>
            <p>
              {invited.emailSent ? 'Le enviamos el enlace por correo.' : 'No se pudo enviar el correo. Mándale tú este enlace.'}
              {' '}Vence el {formatDate(invited.invitation.expires_at)} y solo se muestra ahora.
            </p>
            <p style={{ margin: '16px 0', overflowWrap: 'anywhere' }}><code>{invited.link}</code></p>
            <button type="button" className={styles.button} onClick={copyLink}>Copiar enlace</button>
          </section>
        )}

        {!data && <p>Cargando partners...</p>}
        {data?.invitations.length > 0 && (
          <div className={styles.tableWrapper}>
            <table className={styles.table}>
              <thead><tr><th>Invitación pendiente</th><th>Cuenta</th><th>Vence</th><th>Acciones</th></tr></thead>
              <tbody>
                {data.invitations.map((invitation) => (
                  <tr key={invitation.id}>
                    <td>{invitation.display_name}<br />{invitation.email}</td>
                    <td>{invitation.has_account ? 'Ya existe' : 'Nueva'}</td>
                    <td>{invitation.is_expired ? 'Vencida' : formatDate(invitation.expires_at)}</td>
                    <td>
                      <div className={styles.actions}>
                        <button type="button" className={styles.tab} disabled={isSaving} onClick={() => invite(invitation)}>Enviar enlace nuevo</button>
                        <button type="button" className={styles.danger} onClick={() => cancel(invitation)}>Cancelar</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {data?.partners.length === 0 && <p className={styles.card}>Todavía no hay partners.</p>}
        {data?.partners.length > 0 && (
          <div className={styles.tableWrapper}>
            <table className={styles.table}>
              <thead><tr><th>Partner</th><th>Publicaciones</th><th>Decks</th><th>Estado</th><th>Acciones</th></tr></thead>
              <tbody>
                {data.partners.map((partner) => (
                  <tr key={partner.id}>
                    <td>
                      {partner.is_active ? <Link href={`/partners/${partner.slug}`}>{partner.display_name}</Link> : partner.display_name}
                      <br />{partner.email}
                    </td>
                    <td>{partner.posts}</td>
                    <td>{partner.decks}</td>
                    <td>{partner.is_active ? 'Activo' : 'Desactivado'}</td>
                    <td>
                      <button type="button" className={partner.is_active ? styles.danger : styles.tab} onClick={() => change(`/${partner.id}`, 'PATCH', { is_active: !partner.is_active })}>
                        {partner.is_active ? 'Desactivar' : 'Activar'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {data?.content.length > 0 && (
          <div className={styles.tableWrapper}>
            <table className={styles.table}>
              <thead><tr><th>Publicado hace poco</th><th>Partner</th><th>Fecha</th><th>Acciones</th></tr></thead>
              <tbody>
                {data.content.map((item) => (
                  <tr key={item.id}>
                    <td>{KINDS[item.kind]}: {item.hidden_at ? `${item.title} (oculto)` : <Link href={item.path}>{item.title}</Link>}</td>
                    <td>{item.partner_name}</td>
                    <td>{formatDate(item.date)}</td>
                    <td>
                      <button type="button" className={item.hidden_at ? styles.tab : styles.danger} onClick={() => change('/content', 'PATCH', { type: item.type, id: item.id, hidden: !item.hidden_at })}>
                        {item.hidden_at ? 'Mostrar' : 'Ocultar'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}
