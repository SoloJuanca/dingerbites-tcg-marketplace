'use client';

import { useEffect, useState } from 'react';
import SmartComboBox from '../SmartComboBox/SmartComboBox';
import styles from './TcgProductSelector.module.css';

/** Loads a list from the catalog; it stays empty while there is no url. */
function useCatalogList(url) {
  const [state, setState] = useState({ url: null, items: [], error: '' });
  useEffect(() => {
    if (!url) return undefined;
    let isCurrent = true;
    fetch(url)
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error);
        if (isCurrent) setState({ url, items: body.results, error: '' });
      })
      .catch((error) => isCurrent && setState({ url, items: [], error: error.message || 'No se pudo cargar la lista' }));
    return () => { isCurrent = false; };
  }, [url]);
  const isLoaded = state.url === url;
  return { items: isLoaded ? state.items : [], error: isLoaded ? state.error : '', isLoading: Boolean(url) && !isLoaded };
}

/** Picks a card of the catalog: game, set and card. Calls onSelect with the card, or null. */
export default function TcgProductSelector({ onSelect }) {
  const [gameId, setGameId] = useState(null);
  const [setId, setSetId] = useState(null);
  const [cardId, setCardId] = useState(null);

  const games = useCatalogList('/api/tcg/categories');
  const sets = useCatalogList(gameId && `/api/tcg/${gameId}/groups`);
  const cards = useCatalogList(gameId && setId && `/api/tcg/${gameId}/${setId}/products`);
  const error = games.error || sets.error || cards.error;

  function choose(nextGame, nextSet, nextCard) {
    setGameId(nextGame || null);
    setSetId(nextSet || null);
    setCardId(nextCard || null);
    onSelect(cards.items.find((card) => card.id === nextCard) || null);
  }

  return (
    <div className={styles.container}>
      <div className={styles.field}>
        <label>Juego</label>
        <SmartComboBox
          value={gameId || ''}
          onChange={(value) => choose(Number(value))}
          options={games.items.map((game) => ({ id: game.categoryId, name: game.name }))}
          placeholder="Buscar juego..."
          disabled={games.isLoading}
        />
      </div>
      {gameId && (
        <div className={styles.field}>
          <label>Set</label>
          <SmartComboBox
            value={setId || ''}
            onChange={(value) => choose(gameId, Number(value))}
            options={sets.items.map((set) => ({
              id: set.groupId,
              name: set.abbreviation ? `${set.name} (${set.abbreviation})` : set.name
            }))}
            placeholder={sets.isLoading ? 'Cargando sets...' : 'Buscar set...'}
            disabled={sets.isLoading}
          />
          {!sets.isLoading && !sets.error && sets.items.length === 0 && (
            <small className={styles.helpText}>Todavía estamos importando este juego. Vuelve más tarde.</small>
          )}
        </div>
      )}
      {setId && (
        <div className={styles.field}>
          <label>Carta</label>
          <SmartComboBox
            value={cardId || ''}
            onChange={(value) => choose(gameId, setId, value)}
            options={cards.items.map((card) => ({
              id: card.id,
              name: [card.name, card.collector_number, card.rarity].filter(Boolean).join(' · ')
            }))}
            placeholder={cards.isLoading ? 'Cargando cartas...' : 'Buscar carta por nombre o número...'}
            disabled={cards.isLoading}
          />
        </div>
      )}
      {error && <p role="alert" className={styles.error}>{error}</p>}
    </div>
  );
}
