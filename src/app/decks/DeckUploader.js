'use client';

import { useState } from 'react';
import DeckToCart from '../../components/DeckToCart/DeckToCart';
import { MAX_LIST_LENGTH } from '../../lib/decks/parseDeck';
import styles from './decks.module.css';

export default function DeckUploader({ game }) {
  const [list, setList] = useState('');
  const [error, setError] = useState('');

  async function readFile(event) {
    const [file] = event.target.files;
    event.target.value = ''; // the same file can be chosen again after editing it
    if (!file) return;
    // A character takes up to 4 bytes.
    if (file.size > MAX_LIST_LENGTH * 4) {
      setError('El archivo es demasiado grande para ser un deck');
      return;
    }
    const text = await file.text();
    if (text.includes('\u0000')) {
      setError('Sube la lista como archivo de texto (.txt)');
      return;
    }
    setError('');
    setList(text.slice(0, MAX_LIST_LENGTH));
  }

  return (
    <div className={styles.uploader}>
      <div>
        <label htmlFor="deck-list" className={styles.label}>Tu deck de {game.name}</label>
        <p className={styles.hint}>Exporta el deck como texto desde {game.source} y pégalo aquí.</p>
        <textarea
          id="deck-list"
          className={styles.textarea}
          rows={12}
          maxLength={MAX_LIST_LENGTH}
          placeholder={game.example}
          value={list}
          onChange={(event) => setList(event.target.value)}
          spellCheck={false}
        />
        <label className={styles.file}>
          Subir un archivo .txt
          <input type="file" accept=".txt,.dec,text/plain" onChange={readFile} />
        </label>
        {error && <p role="alert" className={styles.error}>{error}</p>}
      </div>
      <DeckToCart game={game.slug} list={list} showDeck disabled={!list.trim()} />
    </div>
  );
}
