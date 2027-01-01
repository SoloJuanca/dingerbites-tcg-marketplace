'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import AdminLayout from '../../../components/admin/AdminLayout/AdminLayout';
import { useAuth } from '../../../lib/AuthContext';
import { DECK_GAMES, getDeckGame } from '../../../lib/decks/games';
import { MAX_LIST_LENGTH } from '../../../lib/decks/parseDeck';
import styles from './decks.module.css';

const EMPTY = { game: DECK_GAMES[0].slug, name: '', description: '', source_url: '', list: '', is_published: true };

export default function AdminDecksPage() {
  const { apiRequest, isAuthenticated } = useAuth();
  const [decks, setDecks] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await apiRequest('/api/admin/decks');
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setDecks(data.decks);
    } catch (loadError) {
      toast.error(loadError.message || 'No se pudieron cargar los decks');
    }
  }, [apiRequest]);

  useEffect(() => {
    if (isAuthenticated) load();
  }, [isAuthenticated]);

  const change = (field) => (event) => setForm({ ...form, [field]: event.target.value });

  async function save(event) {
    event.preventDefault();
    setIsSaving(true);
    setError('');
    try {
      const response = await apiRequest(form.id ? `/api/admin/decks/${form.id}` : '/api/admin/decks', {
        method: form.id ? 'PUT' : 'POST',
        body: JSON.stringify(form)
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      toast.success('Deck guardado');
      setForm(EMPTY);
      await load();
    } catch (saveError) {
      setError(saveError.message || 'No se pudo guardar el deck');
    } finally {
      setIsSaving(false);
    }
  }

  async function remove(deck) {
    if (!window.confirm(`¿Borrar "${deck.name}"? No se puede deshacer.`)) return;
    try {
      const response = await apiRequest(`/api/admin/decks/${deck.id}`, { method: 'DELETE' });
      if (!response.ok) throw new Error((await response.json()).error);
      if (form.id === deck.id) setForm(EMPTY);
      await load();
    } catch (removeError) {
      toast.error(removeError.message || 'No se pudo borrar el deck');
    }
  }

  return (
    <AdminLayout title="Decks">
      <div className={styles.page}>
        <form className={styles.card} onSubmit={save}>
          <h2>{form.id ? 'Editar deck' : 'Agregar deck'}</h2>
          <label>
            Juego
            <select value={form.game} onChange={change('game')}>
              {DECK_GAMES.map(({ slug, name }) => <option key={slug} value={slug}>{name}</option>)}
            </select>
          </label>
          <label>Nombre<input value={form.name} onChange={change('name')} maxLength={120} required /></label>
          <label>Descripción<textarea rows={2} value={form.description} onChange={change('description')} maxLength={1000} /></label>
          <label>Enlace a la fuente<input type="url" value={form.source_url || ''} onChange={change('source_url')} maxLength={500} /></label>
          <label>
            Lista
            <textarea
              rows={12}
              className={styles.list}
              value={form.list}
              onChange={change('list')}
              placeholder={getDeckGame(form.game).example}
              maxLength={MAX_LIST_LENGTH}
              required
            />
          </label>
          <label className={styles.check}>
            <input type="checkbox" checked={form.is_published} onChange={(event) => setForm({ ...form, is_published: event.target.checked })} />
            Publicado
          </label>
          {error && <p role="alert" className={styles.error}>{error}</p>}
          <div className={styles.actions}>
            <button type="submit" className={styles.primary} disabled={isSaving}>{isSaving ? 'Guardando...' : 'Guardar'}</button>
            {form.id && <button type="button" onClick={() => setForm(EMPTY)}>Cancelar</button>}
          </div>
        </form>

        <section className={styles.card}>
          <h2>Decks del sitio</h2>
          {!decks && <p>Cargando decks...</p>}
          {decks?.length === 0 && <p>Todavía no hay decks.</p>}
          {decks?.map((deck) => (
            <div key={deck.id} className={styles.row}>
              <div>
                <strong>{deck.is_published ? <Link href={`/decks/${deck.slug}`}>{deck.name}</Link> : deck.name}</strong>
                <p>{getDeckGame(deck.game).name} · {deck.is_published ? 'Publicado' : 'Oculto'}</p>
              </div>
              <div className={styles.actions}>
                <button type="button" onClick={() => { setForm(deck); window.scrollTo(0, 0); }}>Editar</button>
                <button type="button" onClick={() => remove(deck)}>Borrar</button>
              </div>
            </div>
          ))}
        </section>
      </div>
    </AdminLayout>
  );
}
