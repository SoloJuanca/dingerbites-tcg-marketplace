// How the condition and the language of an offer are shown. The database keeps the codes.

export const CONDITIONS = [
  { value: 'NM', label: 'Casi nueva', english: 'Near Mint', tone: 'great', description: 'Sin desgaste visible, o con un detalle mínimo.' },
  { value: 'LP', label: 'Poco uso', english: 'Lightly Played', tone: 'good', description: 'Desgaste leve en bordes o esquinas.' },
  { value: 'MP', label: 'Uso moderado', english: 'Moderately Played', tone: 'fair', description: 'Desgaste o rayones que se notan a simple vista.' },
  { value: 'HP', label: 'Muy usada', english: 'Heavily Played', tone: 'poor', description: 'Desgaste fuerte. Se puede jugar con funda.' },
  { value: 'DM', label: 'Dañada', english: 'Damaged', tone: 'poor', description: 'Dobleces, roturas, manchas o escritura.' },
  { value: 'SEALED', label: 'Sellado', tone: 'great', description: 'Producto cerrado, con su empaque original.' },
  { value: 'OPENED', label: 'Abierto', tone: 'fair', description: 'Producto sin sello.' }
];

export const LANGUAGES = [
  { value: 'EN', label: 'Inglés' },
  { value: 'ES', label: 'Español' },
  { value: 'JA', label: 'Japonés' },
  { value: 'PT', label: 'Portugués' },
  { value: 'FR', label: 'Francés' },
  { value: 'DE', label: 'Alemán' },
  { value: 'IT', label: 'Italiano' },
  { value: 'KO', label: 'Coreano' },
  { value: 'ZH', label: 'Chino' }
];

const SEALED_CODES = ['SEALED', 'OPENED'];
const findIn = (list, value) => list.find((item) => item.value === value);

export const getCondition = (code) => findIn(CONDITIONS, code) || { value: code, label: code, tone: 'fair' };
export const getLanguageLabel = (code) => findIn(LANGUAGES, code)?.label || code;
export const isSealedCondition = (code) => SEALED_CODES.includes(code);

/** "Casi nueva (NM)", or just "Sellado": the codes that players use are only for single cards. */
export function getConditionLabel(code) {
  const { label } = getCondition(code);
  return label === code || isSealedCondition(code) ? label : `${label} (${code})`;
}

/** TCGplayer gives a number or a rarity to single cards, and neither to boxes and packs. */
export function getConditionsFor(card) {
  const isSingle = Boolean(card.collector_number || card.rarity);
  return CONDITIONS.filter((item) => isSealedCondition(item.value) !== isSingle);
}
