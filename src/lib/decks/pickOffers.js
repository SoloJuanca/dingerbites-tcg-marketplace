/** Cheapest way to cover the deck without the excluded sellers. Lines may share the same offers. */
function allocate(lines, excluded, shippingPerSeller) {
  const left = new Map();
  const sellers = new Set();
  let units = 0;
  let subtotal = 0;

  const picks = lines.map((line) => {
    const chosen = [];
    let missing = line.quantity;
    for (const offer of line.offers) {
      if (missing === 0) break;
      if (excluded.has(offer.vendor_id)) continue;
      const quantity = Math.min(missing, left.get(offer.id) ?? offer.available);
      if (quantity <= 0) continue;
      left.set(offer.id, (left.get(offer.id) ?? offer.available) - quantity);
      sellers.add(offer.vendor_id);
      chosen.push({ offer, quantity });
      missing -= quantity;
      units += quantity;
      subtotal += offer.price * quantity;
    }
    return chosen;
  });

  return { picks, sellers, units, subtotal, cost: subtotal + sellers.size * shippingPerSeller };
}

/**
 * Chooses the offers of each line. It starts from the cheapest ones and, while it saves money,
 * stops buying from one seller whose cards others also have: each seller charges shipping.
 * It never leaves out a card to save. With shippingPerSeller = 0, only card prices count.
 * @param {{ quantity: number, offers: { id, vendor_id, price, available }[] }[]} lines
 */
export function pickOffers(lines, shippingPerSeller = 0) {
  const sorted = lines.map((line) => ({
    ...line,
    offers: [...line.offers].sort((a, b) => a.price - b.price || (a.id < b.id ? -1 : 1))
  }));

  const excluded = new Set();
  let best = allocate(sorted, excluded, shippingPerSeller);
  while (shippingPerSeller > 0 && best.sellers.size > 1) {
    let better = null;
    for (const seller of best.sellers) {
      const trial = allocate(sorted, new Set([...excluded, seller]), shippingPerSeller);
      if (trial.units === best.units && trial.cost < (better || best).cost) better = { ...trial, seller };
    }
    if (!better) break;
    excluded.add(better.seller);
    best = better;
  }
  return best;
}
