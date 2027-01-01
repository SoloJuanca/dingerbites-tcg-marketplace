// A printing is TCGplayer's "subTypeName": Normal, Holofoil, Reverse Holofoil, 1st Edition...

const PRINTING_BY_FINISH = { normal: 'Normal', foil: 'Foil', reverse_holo: 'Reverse Holofoil' };

export function finishOfPrinting(printing) {
  if (/reverse/i.test(printing)) return 'reverse_holo';
  return /foil|holo/i.test(printing) ? 'foil' : 'normal';
}

export function printingOfFinish(finish) {
  return PRINTING_BY_FINISH[finish] || 'Normal';
}

/** The printing that stands for the card in lists: Normal, or the cheapest one with a price. */
export function pickMainPrice(prices) {
  const priced = prices.filter((price) => price.market_usd !== null);
  return (
    priced.find((price) => price.printing === 'Normal') ||
    priced.sort((a, b) => a.market_usd - b.market_usd)[0] ||
    null
  );
}
