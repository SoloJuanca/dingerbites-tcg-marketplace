'use client';

import { useState } from 'react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import { formatDeckDate, formatPlacing } from '../../lib/decks/labels';
import Icon from '../Icon/Icon';
import styles from './DeckView.module.css';

const VIEWS = [['visual', 'Visual', 'grid_view'], ['list', 'Lista', 'view_list']];
const PLACES = ['zone', 'main', 'side'];

/** Battlefields are wide: the ones that come upright are turned. */
function CardImage({ card, isWide }) {
  const [isUpright, setIsUpright] = useState(false);
  const check = (image) => {
    if (isWide && image?.naturalWidth) setIsUpright(image.naturalHeight > image.naturalWidth);
  };
  if (!card.image) return <span className={styles.noImage}>{card.name}</span>;
  return (
    <img
      ref={check}
      src={card.image}
      alt={card.name}
      loading="lazy"
      className={isUpright ? styles.turned : undefined}
      onLoad={(event) => check(event.currentTarget)}
    />
  );
}

function CardLink({ card, className, children }) {
  return card.slug
    ? <Link href={`/cards/${card.slug}`} className={className} title={card.name}>{children}</Link>
    : <span className={className} title={card.name}>{children}</span>;
}

function Group({ group, view }) {
  const isWide = group.key === 'battlefield';
  return (
    <section className={group.place === 'zone' ? styles[group.key] : undefined}>
      <h3 className={styles.groupTitle}>
        <Icon name={group.icon} size={18} />
        {group.label}
        <span>{group.count}</span>
      </h3>
      {view === 'visual' ? (
        <ul className={isWide ? styles.wideTiles : styles.tiles}>
          {group.cards.map((card, i) => (
            <li key={i}>
              <CardLink card={card} className={isWide ? styles.wideTile : styles.tile}>
                <CardImage card={card} isWide={isWide} />
                <span className={styles.badge}>×{card.quantity}</span>
              </CardLink>
            </li>
          ))}
        </ul>
      ) : (
        <ul className={styles.rows}>
          {group.cards.map((card, i) => (
            <li key={i}>
              <CardLink card={card} className={styles.row}>
                <span className={styles.thumb}>
                  {card.image && <img src={card.image} alt="" loading="lazy" className={isWide ? styles.wideThumb : undefined} />}
                </span>
                <span className={styles.quantity}>{card.quantity}x</span>
                {card.name}
              </CardLink>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Draws a deck. `deck` has its name, player and tournament; only the name is needed. */
export default function DeckView({ view, deck, heading: Heading = 'h2' }) {
  const [mode, setMode] = useState('visual');
  const byPlace = Object.fromEntries(PLACES.map((place) => [place, view.groups.filter((group) => group.place === place)]));
  const facts = [
    deck.event_on && ['calendar_month', `Usado el ${formatDeckDate(deck.event_on)}`],
    deck.event_place && ['location_on', deck.event_place],
    deck.event_players && ['groups', `${deck.event_players} jugadores`],
    deck.format && ['rule', deck.format],
    view.newestSet && ['new_releases', `Cartas hasta ${view.newestSet.name} (${formatDeckDate(view.newestSet.date)})`]
  ].filter(Boolean);

  async function copyList() {
    try {
      await navigator.clipboard.writeText(deck.list);
      toast.success('Lista copiada');
    } catch {
      toast.error('No se pudo copiar la lista');
    }
  }

  return (
    <article className={styles.deck} style={{ '--deck-from': view.colors[0], '--deck-to': view.colors[1] }}>
      <header className={styles.header}>
        {view.domains.some((domain) => domain.image) && (
          <div className={styles.domains}>
            {view.domains.filter((domain) => domain.image).map((domain) => (
              <span key={domain.name} className={styles.domain} role="img" aria-label={domain.name} style={{ backgroundImage: `url("${domain.image}")` }} />
            ))}
          </div>
        )}
        <div className={styles.names}>
          {deck.event_placing && <p className={styles.placing}>{formatPlacing(deck.event_placing)}</p>}
          <Heading className={styles.title}>{deck.name}</Heading>
          {deck.player_name && <p>por <strong>{deck.player_name}</strong></p>}
        </div>
        <div className={styles.event}>
          {deck.event_name && <p className={styles.eventName}>{deck.event_name}</p>}
          <ul className={styles.facts}>
            {facts.map(([icon, text]) => <li key={icon}><Icon name={icon} size={18} />{text}</li>)}
          </ul>
        </div>
      </header>

      <div className={styles.toolbar}>
        <div className={styles.modes} role="group" aria-label="Vista">
          {VIEWS.map(([key, label, icon]) => (
            <button key={key} type="button" aria-pressed={mode === key} className={mode === key ? styles.modeActive : styles.mode} onClick={() => setMode(key)}>
              <Icon name={icon} size={18} />{label}
            </button>
          ))}
        </div>
        {deck.list && <button type="button" className={styles.mode} onClick={copyList}><Icon name="content_copy" size={18} />Copiar lista</button>}
      </div>

      <div className={`${mode === 'visual' ? styles.visual : styles.list} ${byPlace.zone.length > 0 ? styles.withZones : ''}`}>
        {PLACES.filter((place) => byPlace[place].length > 0).map((place) => (
          <div key={place} className={styles[place]}>
            {byPlace[place].map((group) => <Group key={group.key} group={group} view={mode} />)}
          </div>
        ))}
      </div>
    </article>
  );
}
