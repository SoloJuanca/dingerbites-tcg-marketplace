import { getCondition, getLanguageLabel, isSealedCondition } from '../../lib/offerLabels';
import { getRarity } from '../../lib/cardDetails';
import styles from './CardBadges.module.css';

/** isCompact leaves only the code ("NM"), with the full name as help. */
export function ConditionBadge({ code, isCompact = false }) {
  const { label, english, tone } = getCondition(code);
  const showsCode = !isSealedCondition(code) && label !== code;
  return (
    <span className={`${styles.badge} ${styles[tone]}`} title={english ? `${label} (${english})` : label}>
      {showsCode && <strong>{code}</strong>}
      {!(isCompact && showsCode) && label}
    </span>
  );
}

export function LanguageBadge({ code }) {
  return <span className={styles.badge}>{getLanguageLabel(code)}</span>;
}

export function RarityBadge({ rarity, categoryId }) {
  const found = getRarity(rarity, categoryId);
  if (!found) return null;
  return (
    <span className={`${styles.badge} ${styles[`tier${found.tier}`]}`} title={`Rareza: ${found.label}`}>
      <span className={styles.gem} aria-hidden="true" />
      {found.label}
    </span>
  );
}
