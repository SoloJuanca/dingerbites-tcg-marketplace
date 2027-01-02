'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import AdminLayout from '../../../components/admin/AdminLayout/AdminLayout';
import DeckForm from '../../../components/DeckForm/DeckForm';
import { useAuth } from '../../../lib/AuthContext';
import { DECK_GAMES, getDeckGame } from '../../../lib/decks/games';
import { formatDeckDate } from '../../../lib/decks/labels';
import styles from './decks.module.css';

export default function AdminDecksPage() {
  const { apiRequest, isAuthenticated } = useAuth();
  const [decks, setDecks] = useState(null);
  const [editing, setEditing] = useState(null);

  const [isImporting, setIsImporting] = useState(false);
  const [importResult, setImportResult] = useState('');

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

  async function save(deck) {
    const response = await apiRequest(editing ? `/api/admin/decks/${editing.id}` : '/api/admin/decks', {
      method: editing ? 'PUT' : 'POST',
      body: JSON.stringify(deck)
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    toast.success('Deck guardado');
    setEditing(null);
    await load();
  }

  async function importDecks(event) {
    event.preventDefault();
    const game = new FormData(event.currentTarget).get('game');
    setIsImporting(true);
    setImportResult('');
    try {
      const response = await apiRequest('/api/admin/decks/import', { method: 'POST', body: JSON.stringify({ game }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setImportResult([
        `Torneos revisados: ${data.events}. Decks nuevos: ${data.added}. Ya estaban: ${data.known}.`,
        data.unreadable > 0 && `No se pudieron leer ${data.unreadable} (ejemplo: ${data.example}).`
      ].filter(Boolean).join(' '));
      await load();
    } catch (importError) {
      setImportResult(importError.message || 'No se pudieron traer los decks');
    } finally {
      setIsImporting(false);
    }
  }

  async function remove(deck) {
    if (!window.confirm(`¿Borrar "${deck.name}"? No se puede deshacer.`)) return;
    try {
      const response = await apiRequest(`/api/admin/decks/${deck.id}`, { method: 'DELETE' });
      if (!response.ok) throw new Error((await response.json()).error);
      if (editing?.id === deck.id) setEditing(null);
      await load();
    } catch (removeError) {
      toast.error(removeError.message || 'No se pudo borrar el deck');
    }
  }

  return (
    <AdminLayout title="Decks">
      <div className={styles.page}>
        <DeckForm key={editing?.id || 'new'} deck={editing} onSave={save} onCancel={() => setEditing(null)} />

        <form className={styles.card} onSubmit={importDecks}>
          <h2>Traer decks de torneos</h2>
          <p>
            Busca en <a href="https://topdeck.gg" target="_blank" rel="noopener noreferrer">TopDeck.gg</a> los torneos más grandes de
            los últimos 30 días y publica los decks de los primeros 4 lugares. Si no quieres alguno, edítalo y ocúltalo; si lo borras, puede volver.
          </p>
          <div className={styles.actions}>
            <select name="game" aria-label="Juego" disabled={isImporting}>
              {DECK_GAMES.map(({ slug, name }) => <option key={slug} value={slug}>{name}</option>)}
            </select>
            <button type="submit" disabled={isImporting}>{isImporting ? 'Buscando...' : 'Traer decks'}</button>
          </div>
          <p role="status">{importResult}</p>
        </form>

        <section className={styles.card}>
          <h2>Decks del sitio</h2>
          {!decks && <p>Cargando decks...</p>}
          {decks?.length === 0 && <p>Todavía no hay decks.</p>}
          {decks?.map((deck) => (
            <div key={deck.id} className={styles.row}>
              <div>
                <strong>{deck.is_published ? <Link href={`/decks/${deck.slug}`}>{deck.name}</Link> : deck.name}</strong>
                <p>
                  {[getDeckGame(deck.game).name, deck.event_name, deck.event_on && formatDeckDate(deck.event_on), deck.is_published ? 'Publicado' : 'Oculto']
                    .filter(Boolean).join(' · ')}
                </p>
              </div>
              <div className={styles.actions}>
                <button type="button" onClick={() => { setEditing(deck); window.scrollTo(0, 0); }}>Editar</button>
                <button type="button" onClick={() => remove(deck)}>Borrar</button>
              </div>
            </div>
          ))}
        </section>
      </div>
    </AdminLayout>
  );
}
