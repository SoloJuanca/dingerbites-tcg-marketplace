import { getCardDetails, getRarity } from '../../lib/cardDetails';
import styles from './CardDetails.module.css';

export default function CardDetails({ card }) {
  const { facts, texts } = getCardDetails(card);
  const all = [
    { label: 'Juego', value: card.tcg_category_name },
    { label: 'Set', value: card.tcg_group_name },
    { label: 'Número', value: card.collector_number },
    { label: 'Rareza', value: getRarity(card.rarity, card.tcg_category_id)?.label },
    ...facts
  ].filter((fact) => fact.value);

  return (
    <section className={styles.details}>
      <h2>Datos de la carta</h2>
      <dl className={styles.facts}>
        {all.map((fact) => (
          <div key={fact.label}>
            <dt>{fact.label}</dt>
            <dd>{fact.value}</dd>
          </div>
        ))}
      </dl>
      {texts.map((text) => (
        <div key={text.label} className={styles.text}>
          <h3>{text.label}</h3>
          <p>{text.value}</p>
        </div>
      ))}
    </section>
  );
}
