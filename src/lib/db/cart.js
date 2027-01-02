import { query, withTransaction, isUuid } from './index';

const AVAILABLE = '(o.stock_quantity - o.reserved_quantity)';
const IS_SELLABLE = 'EXISTS (SELECT 1 FROM sellable_offers s WHERE s.id = o.id)';

function toQuantity(value) {
  const quantity = Number(value);
  return Number.isInteger(quantity) && quantity > 0 ? quantity : null;
}

/** Cart lines point to an offer (a card from one seller), never to the card itself. */
export async function getCart(userId) {
  const { rows: items } = await query(
    `SELECT ci.id, ci.offer_id, ci.quantity, ci.created_at,
            o.price, o.condition, o.printing, o.language,
            CASE WHEN ${IS_SELLABLE} THEN GREATEST(0, ${AVAILABLE}) ELSE 0 END AS stock_quantity,
            c.id AS card_id, c.tcg_product_id, c.name, c.slug, c.image_url,
            v.display_name AS vendor_name
     FROM cart_items ci
     JOIN offers o ON o.id = ci.offer_id
     JOIN cards c ON c.id = o.card_id
     JOIN vendors v ON v.id = o.vendor_id
     WHERE ci.user_id = $1
     ORDER BY ci.created_at, ci.id`,
    [userId]
  );

  return {
    items,
    totalItems: items.reduce((sum, item) => sum + item.quantity, 0),
    totalPrice: items.reduce((sum, item) => sum + item.price * item.quantity, 0)
  };
}

async function lockAvailableStock(client, offerId) {
  const { rows } = await client.query(
    `SELECT ${AVAILABLE} AS available FROM sellable_offers o WHERE o.id = $1 FOR SHARE`,
    [offerId]
  );
  return rows[0] ? rows[0].available : null;
}

/** Adds units of an offer. Returns null when the offer does not exist or is not for sale. */
export async function addCartItem(userId, offerId, requestedQuantity = 1) {
  const quantity = toQuantity(requestedQuantity);
  if (!quantity) return { error: 'INVALID_QUANTITY' };
  if (!isUuid(offerId)) return null;

  return withTransaction(async (client) => {
    const available = await lockAvailableStock(client, offerId);
    if (available === null) return null;

    // The WHERE also covers two requests adding the same offer at the same time.
    const { rows } = await client.query(
      `INSERT INTO cart_items (user_id, offer_id, quantity)
       SELECT $1, $2, $3::int WHERE $3::int <= $4::int
       ON CONFLICT (user_id, offer_id) DO UPDATE
         SET quantity = cart_items.quantity + EXCLUDED.quantity, updated_at = NOW()
         WHERE cart_items.quantity + EXCLUDED.quantity <= $4::int
       RETURNING id, quantity`,
      [userId, offerId, quantity, available]
    );
    return rows[0] || { error: 'INSUFFICIENT_STOCK', availableStock: Math.max(0, available) };
  });
}

/**
 * Adds many offers at once, such as the cards of a deck. Each one is added up to its stock.
 * Returns how many units went in.
 */
export async function addCartItems(userId, lines = []) {
  const quantities = new Map();
  for (const line of lines.slice(0, 1000)) {
    const quantity = toQuantity(line?.quantity);
    if (quantity && isUuid(line?.offerId)) {
      quantities.set(line.offerId, quantity + (quantities.get(line.offerId) || 0));
    }
  }
  if (quantities.size === 0) return 0;

  return withTransaction(async (client) => {
    const countUnits = async () => {
      const { rows } = await client.query(
        'SELECT COALESCE(SUM(quantity), 0) AS units FROM cart_items WHERE user_id = $1',
        [userId]
      );
      return rows[0].units;
    };
    // One addition at a time per user, so the count is exact.
    await client.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [userId]);
    const before = await countUnits();
    await client.query(
      `INSERT INTO cart_items AS ci (user_id, offer_id, quantity)
       SELECT $1, o.id, LEAST(line.quantity, ${AVAILABLE})
       FROM UNNEST($2::uuid[], $3::int[]) AS line(offer_id, quantity)
       JOIN sellable_offers o ON o.id = line.offer_id
       WHERE ${AVAILABLE} > 0
       ON CONFLICT (user_id, offer_id) DO UPDATE SET
         quantity = GREATEST(ci.quantity, LEAST(
           ci.quantity + EXCLUDED.quantity,
           (SELECT ${AVAILABLE} FROM offers o WHERE o.id = ci.offer_id)
         )),
         updated_at = NOW()`,
      [userId, [...quantities.keys()], [...quantities.values()]]
    );
    return (await countUnits()) - before;
  });
}

/**
 * Joins the cart kept in the browser with the saved one. It keeps the larger quantity of
 * each offer, so running it again on every page load never adds units twice.
 */
export async function mergeCart(userId, lines = []) {
  const quantities = new Map();
  for (const line of lines.slice(0, 200)) {
    const quantity = toQuantity(line?.quantity);
    if (quantity && isUuid(line?.offerId)) {
      quantities.set(line.offerId, Math.max(quantity, quantities.get(line.offerId) || 0));
    }
  }
  if (quantities.size === 0) return;

  await query(
    `INSERT INTO cart_items (user_id, offer_id, quantity)
     SELECT $1, o.id, LEAST(line.quantity, ${AVAILABLE})
     FROM UNNEST($2::uuid[], $3::int[]) AS line(offer_id, quantity)
     JOIN sellable_offers o ON o.id = line.offer_id
     WHERE ${AVAILABLE} > 0
     ON CONFLICT (user_id, offer_id) DO UPDATE
       SET quantity = GREATEST(cart_items.quantity, EXCLUDED.quantity), updated_at = NOW()`,
    [userId, [...quantities.keys()], [...quantities.values()]]
  );
}

export async function updateCartItem(userId, cartItemId, requestedQuantity) {
  const quantity = toQuantity(requestedQuantity);
  if (!quantity) return { error: 'INVALID_QUANTITY' };
  if (!isUuid(cartItemId)) return null;

  const { rows } = await query(
    `SELECT ci.id, CASE WHEN ${IS_SELLABLE} THEN GREATEST(0, ${AVAILABLE}) ELSE 0 END AS available
     FROM cart_items ci JOIN offers o ON o.id = ci.offer_id
     WHERE ci.id = $1 AND ci.user_id = $2`,
    [cartItemId, userId]
  );
  if (!rows[0]) return null;
  if (rows[0].available < quantity) {
    return { error: 'INSUFFICIENT_STOCK', availableStock: rows[0].available };
  }

  const updated = await query(
    `UPDATE cart_items SET quantity = $3, updated_at = NOW()
     WHERE id = $1 AND user_id = $2 RETURNING id, quantity`,
    [cartItemId, userId, quantity]
  );
  return updated.rows[0] || null;
}

export async function removeCartItem(userId, cartItemId) {
  if (!isUuid(cartItemId)) return false;
  const { rowCount } = await query(
    'DELETE FROM cart_items WHERE id = $1 AND user_id = $2',
    [cartItemId, userId]
  );
  return rowCount > 0;
}

export async function clearCart(userId) {
  await query('DELETE FROM cart_items WHERE user_id = $1', [userId]);
}
