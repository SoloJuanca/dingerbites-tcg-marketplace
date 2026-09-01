import { query, withTransaction } from './index';

export async function getOfferById(id, client = null) {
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

export async function createOffer(data) {
  const { rows } = await query(
    `INSERT INTO offers (card_id, vendor_id, condition, language, finish, price, stock_quantity, source)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
     ON CONFLICT (card_id, vendor_id, condition, language, finish)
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
      data.finish || 'normal',
      data.price,
      data.stock_quantity || 0,
      data.source || 'vendor'
    ]
  );
  return rows[0];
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
       AND is_active = true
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
     FROM offers o
     JOIN vendors v ON v.id = o.vendor_id
     WHERE o.card_id = $1 AND o.is_active = true AND (o.stock_quantity - o.reserved_quantity) > 0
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
