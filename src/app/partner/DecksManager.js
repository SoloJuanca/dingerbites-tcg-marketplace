'use client';

import { useState } from 'react';
import DeckForm from '../../components/DeckForm/DeckForm';
import { getGameBySlug } from '../../lib/games';
import ContentList from './ContentList';
import styles from './partner.module.css';

export default function DecksManager({ decks, save }) {
  const [editing, setEditing] = useState(null); // a deck, or {} for a new one

  async function submit(deck) {
    await save(editing.id ? `/decks/${editing.id}` : '/decks', editing.id ? 'PUT' : 'POST', deck);
    setEditing(null);
  }

  if (editing) {
    return (
      <>
        <button type="button" className={`${styles.button} ${styles.back}`} onClick={() => setEditing(null)}>Volver a mis decks</button>
        <DeckForm key={editing.id || 'new'} deck={editing.id ? editing : null} onSave={submit} onCancel={() => setEditing(null)} />
      </>
    );
  }
  return (
    <section className={styles.card}>
      <div className={styles.heading}>
        <h2>Decks</h2>
        <button type="button" className={styles.primary} onClick={() => setEditing({})}>Agregar deck</button>
      </div>
      <ContentList
        items={decks.map((deck) => ({ ...deck, title: deck.name, detail: getGameBySlug(deck.game)?.name, href: `/decks/${deck.slug}` }))}
        emptyMessage="Todavía no tienes decks. Pega tu lista y la gente podrá comprar sus cartas desde ahí."
        onEdit={(id) => setEditing(decks.find((deck) => deck.id === id))}
        onRemove={(id) => save(`/decks/${id}`, 'DELETE')}
      />
    </section>
  );
}
