'use client';

import { useState } from 'react';
import { DECK_GAMES, getDeckGame } from '../../lib/decks/games';
import { MAX_LIST_LENGTH } from '../../lib/decks/parseDeck';
import styles from './DeckForm.module.css';

const EMPTY = {
  game: DECK_GAMES[0].slug, name: '', description: '', source_url: '', list: '', is_published: true,
  format: '', player_name: '', event_name: '', event_place: '', event_on: '', event_players: '', event_placing: ''
};

/**
 * Form to add or edit a deck. Give it a `key` with the id of the deck, so it starts again with each one.
 * onSave(deck) saves it, and throws an error with the message to show when it cannot.
 */
export default function DeckForm({ deck = null, onSave, onCancel }) {
  const [form, setForm] = useState({ ...EMPTY, ...deck });
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const field = (name) => ({
    value: form[name] ?? '',
    onChange: (event) => setForm({ ...form, [name]: event.target.value })
  });

  async function save(event) {
    event.preventDefault();
    setIsSaving(true);
    setError('');
    try {
      await onSave(form);
      if (!deck) setForm(EMPTY);
    } catch (saveError) {
      setError(saveError.message || 'No se pudo guardar el deck');
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <form className={styles.form} onSubmit={save}>
      <h2>{deck ? 'Editar deck' : 'Agregar deck'}</h2>
      <div className={styles.fields}>
        <label>
          Juego
          <select {...field('game')}>
            {DECK_GAMES.map(({ slug, name }) => <option key={slug} value={slug}>{name}</option>)}
          </select>
        </label>
        <label>Nombre<input {...field('name')} maxLength={120} required /></label>
        <label>Formato<input {...field('format')} maxLength={60} placeholder="Standard" /></label>
      </div>
      <label>Descripción<textarea rows={2} {...field('description')} maxLength={1000} /></label>
      <label>
        Lista
        <textarea rows={12} className={styles.list} {...field('list')} placeholder={getDeckGame(form.game).example} maxLength={MAX_LIST_LENGTH} required />
      </label>

      <h3>Dónde se usó (opcional)</h3>
      <div className={styles.fields}>
        <label>Jugador<input {...field('player_name')} maxLength={120} /></label>
        <label>Torneo<input {...field('event_name')} maxLength={160} /></label>
        <label>Tienda o ciudad<input {...field('event_place')} maxLength={160} /></label>
        <label>Fecha de uso<input type="date" {...field('event_on')} /></label>
        <label>Lugar que obtuvo<input type="number" min="1" {...field('event_placing')} /></label>
        <label>Número de jugadores<input type="number" min="1" {...field('event_players')} /></label>
      </div>
      <label>Enlace a la fuente<input type="url" {...field('source_url')} maxLength={500} /></label>

      <label className={styles.check}>
        <input type="checkbox" checked={form.is_published} onChange={(event) => setForm({ ...form, is_published: event.target.checked })} />
        Publicado
      </label>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      <div className={styles.actions}>
        <button type="submit" className={styles.primary} disabled={isSaving}>{isSaving ? 'Guardando...' : 'Guardar'}</button>
        {deck && onCancel && <button type="button" onClick={onCancel}>Cancelar</button>}
      </div>
    </form>
  );
}
