import { query, withTransaction, isUuid } from './index';
import { finishOfPrinting, printingOfFinish } from '../printing';

export async function getOfferById(id, client = null) {
  if (!isUuid(id)) return null;
  const q = client ? client.query.bind(client) : query;
  const { rows } = await q('SELECT * FROM offers WHERE id = $1', [id]);
  return rows[0] || null;
}

export async function getOffersByVendor(vendorId, { limit = 100, offset = 0 } = {}) {
  const { rows } = await query(
    `SELECT o.*, c.name AS card_name, c.slug AS card_slug, c.image_url, c.tcg_product_id
     FROM offers o
     JOIN cards c ON c.id = o.card_id
     WHERE o.vendor_id = $1
     ORDER BY o.updated_at DESC
     LIMIT $2 OFFSET $3`,
    [vendorId, limit, offset]
  );
  return rows;
}

export async function createOffer(data, client = { query }) {
  const printing = data.printing || printingOfFinish(data.finish);
  const { rows } = await client.query(
    `INSERT INTO offers (card_id, vendor_id, condition, language, finish, price, stock_quantity, source, printing)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
     ON CONFLICT (card_id, vendor_id, condition, language, printing)
     DO UPDATE SET price = EXCLUDED.price,
       stock_quantity = EXCLUDED.stock_quantity,
       is_active = true,
       updated_at = NOW()
     RETURNING *`,
    [
      data.card_id,
      data.vendor_id,
      data.condition || 'NM',
      data.language || 'EN',
      finishOfPrinting(printing),
      data.price,
      data.stock_quantity || 0,
      data.source || 'vendor',
      printing
    ]
  );
  return rows[0];
}

/**
 * Publishes an offer of a seller within their limits. The seller's row is locked, so several
 * requests at once cannot go over them, nor slip in while an admin is suspending the seller.
 */
export async function publishOffer(vendorId, data) {
  return withTransaction(async (client) => {
    const { rows: [vendor] } = await client.query(
      `SELECT is_platform, status, charges_enabled, max_active_offers, max_offer_price
       FROM vendors WHERE id = $1 FOR UPDATE`,
      [vendorId]
    );
    if (!vendor) return { error: 'NOT_ALLOWED' };
    if (!vendor.is_platform) {
      if (vendor.status !== 'active' || !vendor.charges_enabled) return { error: 'NOT_ALLOWED' };
      if (vendor.max_offer_price !== null && data.price > vendor.max_offer_price) {
        return { error: 'PRICE_LIMIT', limit: vendor.max_offer_price };
      }
      // Editing an offer that is already published does not use another place.
      const { rows: [{ active }] } = await client.query(
        `SELECT COUNT(*) AS active FROM offers
         WHERE vendor_id = $1 AND is_active AND stock_quantity > 0
           AND NOT (card_id = $2 AND condition = $3 AND language = $4 AND printing = $5)`,
        [vendorId, data.card_id, data.condition, data.language, data.printing || printingOfFinish(data.finish)]
      );
      if (vendor.max_active_offers !== null && active >= vendor.max_active_offers) {
        return { error: 'OFFER_LIMIT', limit: vendor.max_active_offers };
      }
    }
    return { offer: await createOffer({ ...data, vendor_id: vendorId }, client) };
  });
}

export async function updateOfferStock(offerId, stockQuantity, client = null) {
  const q = client ? client.query.bind(client) : query;
  const { rows } = await q(
    `UPDATE offers SET stock_quantity = $2, updated_at = NOW() WHERE id = $1 RETURNING *`,
    [offerId, stockQuantity]
  );
  return rows[0];
}

export async function reserveOfferStock(client, offerId, quantity) {
  const { rows } = await client.query(
    `UPDATE offers
     SET reserved_quantity = reserved_quantity + $2, updated_at = NOW()
     WHERE id = $1
       AND id IN (SELECT id FROM sellable_offers WHERE id = $1)
       AND (stock_quantity - reserved_quantity) >= $2
     RETURNING *`,
    [offerId, quantity]
  );
  if (rows.length === 0) {
    const err = new Error('Stock insuficiente');
    err.code = 'INSUFFICIENT_STOCK';
    throw err;
  }
  return rows[0];
}

export async function releaseOfferStock(client, offerId, quantity) {
  const { rows } = await client.query(
    `UPDATE offers
     SET reserved_quantity = GREATEST(0, reserved_quantity - $2), updated_at = NOW()
     WHERE id = $1
     RETURNING *`,
    [offerId, quantity]
  );
  return rows[0];
}

export async function commitOfferStock(client, offerId, quantity) {
  const { rows } = await client.query(
    `UPDATE offers
     SET stock_quantity = GREATEST(0, stock_quantity - $2),
         reserved_quantity = GREATEST(0, reserved_quantity - $2),
         updated_at = NOW()
     WHERE id = $1
     RETURNING *`,
    [offerId, quantity]
  );
  return rows[0];
}

export async function upsertPlatformOfferFromSync({ cardId, vendorId, condition, language, finish, price, stockQuantity }) {
  return createOffer({
    card_id: cardId,
    vendor_id: vendorId,
    condition,
    language,
    finish,
    price,
    stock_quantity: stockQuantity,
    source: 'ecommerce_sync'
  });
}

export async function allocateOffersForQuantity(cardId, quantity, platformVendorId) {
  const { rows: offers } = await query(
    `SELECT o.*, v.is_platform
     FROM sellable_offers o
     JOIN vendors v ON v.id = o.vendor_id
     WHERE o.card_id = $1 AND (o.stock_quantity - o.reserved_quantity) > 0
     ORDER BY v.is_platform DESC, o.price ASC`,
    [cardId]
  );

  const allocations = [];
  let remaining = quantity;

  for (const offer of offers) {
    if (remaining <= 0) break;
    const available = offer.stock_quantity - offer.reserved_quantity;
    if (available <= 0) continue;
    const take = Math.min(available, remaining);
    allocations.push({ offer, quantity: take });
    remaining -= take;
  }

  return { allocations, remaining };
}

export async function reserveAllocations(checkoutId, allocations, expiresAt) {
  return withTransaction(async (client) => {
    const reserved = [];
    for (const { offer, quantity } of allocations) {
      const updated = await reserveOfferStock(client, offer.id, quantity);
      await client.query(
        `INSERT INTO stock_reservations (checkout_id, offer_id, quantity, expires_at)
         VALUES ($1, $2, $3, $4)`,
        [checkoutId, offer.id, quantity, expiresAt]
      );
      reserved.push({ offer: updated, quantity });
    }
    return reserved;
  });
}
