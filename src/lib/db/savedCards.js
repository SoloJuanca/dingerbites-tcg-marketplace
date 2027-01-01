import { query, isUuid } from './index';
import { getUsdToMxn, toMxn } from '../exchangeRate';

// Lists of cards a user keeps: wishlist and back-in-stock reminders.

const CARD_STOCK = `
  LEFT JOIN LATERAL (
    SELECT MIN(o.price) AS min_price, SUM(o.stock_quantity - o.reserved_quantity) AS available
    FROM sellable_offers o
    WHERE o.card_id = c.id AND o.stock_quantity > o.reserved_quantity
  ) agg ON true`;

export async function listWishlist(userId) {
  const { rows } = await query(
    `SELECT w.id AS wishlist_id, w.created_at AS added_at, c.id, c.slug, c.name, c.image_url,
            c.tcg_product_id, c.tcg_category_name AS category_name, c.tcg_group_name,
            agg.min_price, c.market_price_usd,
            COALESCE(agg.available, 0) AS stock_quantity
     FROM wishlist_items w
     JOIN cards c ON c.id = w.card_id
     ${CARD_STOCK}
     WHERE w.user_id = $1 AND c.is_active
     ORDER BY w.created_at DESC`,
    [userId]
  );
  const { rate } = await getUsdToMxn();
  return rows.map(({ min_price, market_price_usd, ...row }) => ({
    ...row,
    price: min_price ?? toMxn(market_price_usd, rate) ?? 0
  }));
}

/** Returns 'not_found', 'exists' or the new row. */
export async function addToWishlist(userId, cardId) {
  if (!isUuid(cardId)) return 'not_found';
  const card = await query('SELECT 1 FROM cards WHERE id = $1 AND is_active', [cardId]);
  if (card.rowCount === 0) return 'not_found';

  const { rows } = await query(
    `INSERT INTO wishlist_items (user_id, card_id) VALUES ($1, $2)
     ON CONFLICT DO NOTHING RETURNING id`,
    [userId, cardId]
  );
  return rows[0] || 'exists';
}

export async function removeFromWishlist(userId, cardId) {
  if (!isUuid(cardId)) return false;
  const { rowCount } = await query(
    'DELETE FROM wishlist_items WHERE user_id = $1 AND card_id = $2',
    [userId, cardId]
  );
  return rowCount > 0;
}

export async function listStockAlerts(userId) {
  const { rows } = await query(
    `SELECT a.id, a.card_id, a.created_at, a.updated_at, c.slug, c.name, c.image_url,
            COALESCE(agg.available, 0) AS stock_quantity
     FROM stock_alerts a
     JOIN cards c ON c.id = a.card_id
     ${CARD_STOCK}
     WHERE a.user_id = $1 AND a.is_active AND c.is_active
     ORDER BY a.created_at DESC`,
    [userId]
  );
  return rows.map((row) => ({
    id: row.id,
    product_id: row.card_id,
    created_at: row.created_at,
    updated_at: row.updated_at,
    is_active: true,
    product: {
      id: row.card_id,
      slug: row.slug,
      name: row.name,
      image: row.image_url || '',
      stock_quantity: row.stock_quantity
    }
  }));
}

export async function addStockAlert(userId, cardId) {
  if (!isUuid(cardId)) return null;
  const { rows } = await query(
    `INSERT INTO stock_alerts (user_id, card_id)
     SELECT $1, id FROM cards WHERE id = $2 AND is_active
     ON CONFLICT (user_id, card_id) DO UPDATE SET is_active = true, updated_at = NOW()
     RETURNING id`,
    [userId, cardId]
  );
  return rows[0] || null;
}

export async function removeStockAlert(userId, cardId) {
  if (!isUuid(cardId)) return false;
  const { rowCount } = await query(
    `UPDATE stock_alerts SET is_active = false, updated_at = NOW()
     WHERE user_id = $1 AND card_id = $2 AND is_active`,
    [userId, cardId]
  );
  return rowCount > 0;
}

export async function getAvailableStock(cardId) {
  const { rows } = await query(
    `SELECT COALESCE(SUM(stock_quantity - reserved_quantity), 0) AS available
     FROM sellable_offers WHERE card_id = $1 AND stock_quantity > reserved_quantity`,
    [cardId]
  );
  return rows[0].available;
}

export async function listStockAlertSubscribers(cardId) {
  const { rows } = await query(
    `SELECT u.id, u.email, u.first_name
     FROM stock_alerts a JOIN users u ON u.id = a.user_id
     WHERE a.card_id = $1 AND a.is_active AND u.is_active`,
    [cardId]
  );
  return rows;
}
