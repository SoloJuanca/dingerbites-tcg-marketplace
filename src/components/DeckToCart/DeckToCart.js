'use client';

import { useState } from 'react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import { useAuth } from '../../lib/AuthContext';
import { useCart } from '../../lib/CartContext';
import DeckView from '../DeckView/DeckView';
import styles from './DeckToCart.module.css';

const CONDITIONS = [
  ['NM', 'Near Mint'],
  ['LP', 'Lightly Played o mejor'],
  ['MP', 'Moderately Played o mejor'],
  ['HP', 'Heavily Played o mejor'],
  ['DM', 'Cualquiera']
];

const MISSING = {
  unknown_card: 'No encontramos esta carta en el catálogo. Revisa el nombre o el número.',
  worse_condition: 'Solo la venden en peor condición.',
  no_stock: 'Nadie la tiene a la venta.'
};

const formatPrice = (value) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(value);
const count = (amount, one, many) => `${amount} ${amount === 1 ? one : many}`;

/** Finds who sells the cards of a list and adds them to the cart. `showDeck` also draws it. */
export default function DeckToCart({ game, list, showDeck = false, disabled = false }) {
  const { user, apiRequest } = useAuth();
  const { addManyToCart } = useCart();
  const [minCondition, setMinCondition] = useState('LP');
  const [saveOnShipping, setSaveOnShipping] = useState(true);
  const [quote, setQuote] = useState(null);
  const [skipped, setSkipped] = useState(new Set());
  const [isLoading, setIsLoading] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [wasAdded, setWasAdded] = useState(false);
  const [error, setError] = useState('');

  const request = JSON.stringify({ game, list, minCondition, saveOnShipping });
  const isOutdated = quote !== null && quote.request !== request;

  async function findOffers() {
    setIsLoading(true);
    setError('');
    try {
      const response = await fetch('/api/decks/quote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: request
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setQuote({ ...data, request, list });
      setSkipped(new Set());
      setWasAdded(false);
    } catch (quoteError) {
      setQuote(null);
      setError(quoteError.message || 'No se pudo revisar el deck');
    } finally {
      setIsLoading(false);
    }
  }

  const picks = (quote?.lines || []).flatMap((line, i) => (skipped.has(i) ? [] : line.picks));
  const units = picks.reduce((sum, pick) => sum + pick.quantity, 0);
  const subtotal = picks.reduce((sum, pick) => sum + pick.price * pick.quantity, 0);
  const sellers = new Set(picks.map((pick) => pick.vendor_id)).size;
  const wanted = (quote?.lines || []).reduce((sum, line) => sum + line.quantity, 0);
  const found = (quote?.lines || []).reduce((sum, line) => sum + line.found, 0);

  async function addToCart() {
    setIsAdding(true);
    try {
      // The same offer can cover two lines, such as the main deck and the sideboard.
      const items = new Map();
      for (const pick of picks) {
        const known = items.get(pick.id);
        items.set(pick.id, { ...pick, quantity: pick.quantity + (known?.quantity || 0) });
      }
      const added = await addManyToCart([...items.values()], user, apiRequest);
      setWasAdded(true);
      if (added === units) toast.success(`Agregamos ${count(added, 'carta', 'cartas')} a tu carrito`);
      else toast(`Agregamos ${added} de ${units} cartas: tu carrito ya tenía todo lo disponible del resto`);
    } catch (addError) {
      toast.error(addError.message || 'No se pudo agregar al carrito');
    } finally {
      setIsAdding(false);
    }
  }

  function toggle(index) {
    const next = new Set(skipped);
    if (!next.delete(index)) next.add(index);
    setSkipped(next);
    setWasAdded(false);
  }

  return (
    <section className={styles.section}>
      <div className={styles.options}>
        <label className={styles.field}>
          Condición mínima
          <select value={minCondition} onChange={(event) => setMinCondition(event.target.value)}>
            {CONDITIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className={styles.field}>
          Prefiero
          <select value={saveOnShipping ? 'total' : 'cards'} onChange={(event) => setSaveOnShipping(event.target.value === 'total')}>
            <option value="total">Menor total con envíos</option>
            <option value="cards">Cartas más baratas</option>
          </select>
        </label>
        <button type="button" className={styles.button} onClick={findOffers} disabled={disabled || isLoading}>
          {isLoading ? 'Buscando...' : 'Buscar cartas'}
        </button>
      </div>

      {error && <p role="alert" className={styles.error}>{error}</p>}
      {isOutdated && !isLoading && <p role="status" className={styles.notice}>Cambiaste la lista o las opciones. Busca otra vez para actualizar.</p>}

      {quote && (
        <div className={isOutdated ? styles.outdated : undefined}>
          {showDeck && quote.lines.length > 0 && (
            <div className={styles.deck}><DeckView view={quote.view} deck={{ name: 'Tu deck', list: quote.list }} /></div>
          )}
          <h2 className={styles.heading}>Encontramos {found} de {count(wanted, 'carta', 'cartas')}</h2>
          {quote.unread.length > 0 && (
            <div className={styles.notice}>
              <p>No pudimos leer {count(quote.unread.length, 'línea', 'líneas')}. Cada una debe llevar cantidad y carta:</p>
              <ul>{quote.unread.slice(0, 10).map((line, i) => <li key={i}>{line.slice(0, 120)}</li>)}</ul>
            </div>
          )}

          <ul className={styles.lines}>
            {quote.lines.map((line, i) => (
              <li key={i} className={skipped.has(i) ? styles.lineSkipped : styles.line}>
                <input
                  type="checkbox"
                  checked={line.found > 0 && !skipped.has(i)}
                  disabled={line.found === 0}
                  onChange={() => toggle(i)}
                  aria-label={`Incluir ${line.name}`}
                />
                {line.picks[0]?.image
                  ? <img src={line.picks[0].image} alt="" width={48} height={67} loading="lazy" className={styles.image} />
                  : <span className={styles.image} />}
                <div className={styles.card}>
                  <p className={styles.name}>
                    {line.quantity} × {line.slug ? <Link href={`/cards/${line.slug}`}>{line.name}</Link> : line.name}
                    {line.section === 'side' && <span className={styles.tag}>Sideboard</span>}
                  </p>
                  {line.picks.map((pick) => (
                    <p key={pick.id} className={styles.pick}>
                      <span>
                        {pick.quantity} de {pick.vendor_name}: {[pick.set_name, pick.condition, pick.language, pick.printing].filter(Boolean).join(' · ')}
                      </span>
                      <strong>{formatPrice(pick.price * pick.quantity)}</strong>
                    </p>
                  ))}
                  {line.isGuess && line.found > 0 && (
                    <p className={styles.warning}>Hay varias cartas con este nombre. Confirma que sea la tuya o agrega su número a la lista.</p>
                  )}
                  {line.missingReason && (
                    <p className={styles.warning}>
                      {line.found > 0
                        ? `Encontramos ${line.found} de ${line.quantity}${line.missingReason === 'worse_condition' ? '; las demás están en peor condición' : ''}.`
                        : MISSING[line.missingReason]}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ul>

          {found > 0 && (
            <div className={styles.summary}>
              <div>
                <p><strong>{count(units, 'carta', 'cartas')} · {formatPrice(subtotal)}</strong></p>
                <p className={styles.muted}>
                  {count(sellers, 'vendedor', 'vendedores')}. Envío aproximado: {formatPrice(sellers * quote.estimatedShipping)}. El costo final se calcula al pagar.
                </p>
              </div>
              {wasAdded
                ? <Link href="/cart" className={styles.button}>Ver mi carrito</Link>
                : (
                  <button type="button" className={styles.button} onClick={addToCart} disabled={units === 0 || isAdding || isOutdated || isLoading}>
                    {isAdding ? 'Agregando...' : 'Llenar mi carrito'}
                  </button>
                )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
