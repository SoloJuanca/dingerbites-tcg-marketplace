import test from 'node:test';
import assert from 'node:assert/strict';
import { getCardDetails, getRarity, getRarityOptions, htmlToText, readAttributes } from '../cardDetails.js';
import { getConditionsFor, getConditionLabel, getLanguageLabel } from '../offerLabels.js';
import { cutToRange, getTicks } from '../chartScale.js';

// Values copied from https://tcgcsv.com/tcgplayer/<game>/<set>/products.
const details = (categoryId, fields) =>
  getCardDetails({
    tcg_category_id: categoryId,
    attributes: readAttributes(Object.entries(fields).map(([name, value]) => ({ name, value })))
  });
const factsOf = (result) => Object.fromEntries(result.facts.map((fact) => [fact.label, fact.value]));

test('each game shows its own data', () => {
  assert.deepEqual(factsOf(details(3, {
    Number: '138/195', UPC: '1', 'Card Type': 'Colorless', HP: '220', Stage: 'Basic', Weakness: 'Lx2', Resistance: 'F-30', RetreatCost: '2'
  })), {
    Tipo: 'Incoloro', PS: '220', Fase: 'Básico', Debilidad: 'Rayo ×2', Resistencia: 'Lucha −30', 'Costo de retirada': '2'
  });
  assert.deepEqual(factsOf(details(68, {
    Color: 'Green;Red', CardType: 'Leader', Life: '4', Subtypes: 'Heart Pirates;Supernovas', Counterplus: '1000'
  })), { Tipo: 'Líder', Color: 'Verde, Rojo', Vida: '4', Counter: '+1000', Afiliación: 'Heart Pirates, Supernovas' });
  assert.deepEqual(factsOf(details(89, { 'Card Type': 'Champion Unit', Domain: 'Fury', 'Energy Cost': '0', Might: '5' })),
    { Tipo: 'Unidad campeona', Dominio: 'Furia', 'Costo de energía': '0', Fuerza: '5' });
  assert.deepEqual(factsOf(details(1, { SubType: 'Creature — Human Wizard', P: '2', T: '3' })),
    { Tipo: 'Creature — Human Wizard', Fuerza: '2', Resistencia: '3' });
});

test('a card without data, or of another game, shows nothing extra', () => {
  assert.equal(readAttributes(undefined), null);
  assert.equal(readAttributes([{ name: 'Number', value: '1' }, { name: 'HP', value: '' }]), null);
  assert.deepEqual(getCardDetails({ tcg_category_id: 3, attributes: null }), { facts: [], texts: [] });
  assert.deepEqual(getCardDetails({ tcg_category_id: 2, attributes: { Description: 'Hi' } }).texts, [{ label: 'Descripción', value: 'Hi' }]);
});

test('rules become plain text', () => {
  assert.equal(htmlToText('Haste\r\n<br>Draw <em>two</em> &amp; go &#8212; <script>x</script>'), 'Haste\nDraw two & go — x');
});

test('rarity depends on the game', () => {
  assert.equal(getRarity('L', 1).label, 'Tierra básica');
  assert.equal(getRarity('L', 68).label, 'Líder');
  assert.equal(getRarity('R', 1).key, getRarity('Rare', 3).key);
  assert.equal(getRarity('Illustration Rare', 3).label, 'Illustration Rare');
  assert.equal(getRarity(null, 3), null);
  assert.deepEqual(getRarityOptions([{ name: 'R', tcg_category_id: 1 }, { name: 'Rare', tcg_category_id: 3 }, { name: 'C', tcg_category_id: 1 }]),
    [{ value: 'common', label: 'Común' }, { value: 'rare', label: 'Rara' }]);
});

test('conditions offered for single cards and for sealed products', () => {
  assert.deepEqual(getConditionsFor({ collector_number: '4/102' }).map((item) => item.value), ['NM', 'LP', 'MP', 'HP', 'DM']);
  assert.deepEqual(getConditionsFor({}).map((item) => item.value), ['SEALED', 'OPENED']);
  assert.equal(getConditionLabel('NM'), 'Casi nueva (NM)');
  assert.equal(getConditionLabel('SEALED'), 'Sellado');
  assert.equal(getLanguageLabel('XX'), 'XX');
});

test('a range starts with the price the card had that day', () => {
  const points = [{ day: '2026-01-01', price: 1 }, { day: '2026-06-01', price: 2 }, { day: '2026-12-31', price: 3 }];
  assert.deepEqual(cutToRange(points, 91), [{ day: '2026-10-01', price: 2 }, { day: '2026-12-31', price: 3 }]);
  assert.equal(cutToRange(points, null), points);
});

test('the axis has round values that cover the prices', () => {
  assert.deepEqual(getTicks(12, 47), [0, 20, 40, 60]);
  for (const [min, max] of [[5, 5], [0.05, 0.05], [0.1, 0.35], [990, 1010], [1, 98000]]) {
    const ticks = getTicks(min, max);
    assert.ok(ticks[0] <= min && ticks.at(-1) >= max && ticks.length >= 2 && ticks.length <= 6, `${min}-${max}: ${ticks}`);
  }
});
