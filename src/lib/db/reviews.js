import { query, isUuid, toPage, toLimit, buildPagination } from './index';

/** Public reviews of cards. The author's email is never returned. */
export async function listCardReviews({ cardId, rating, page: rawPage, limit: rawLimit } = {}) {
  const page = toPage(rawPage);
  const limit = toLimit(rawLimit, 10);
  if (cardId && !isUuid(cardId)) return { reviews: [], pagination: buildPagination(0, page, limit) };

  const filter = `WHERE r.is_approved AND ($1::uuid IS NULL OR r.card_id = $1)
                    AND ($2::int IS NULL OR r.rating = $2)`;
  const params = [cardId || null, Number.parseInt(rating, 10) || null];

  const [list, count] = await Promise.all([
    query(
      `SELECT r.id, r.card_id AS product_id, r.rating, r.title, r.comment, r.created_at,
              r.created_at AS date, c.name AS product_name, c.slug AS product_slug,
              TRIM(u.first_name || ' ' || LEFT(u.last_name, 1)) AS author,
              EXISTS (
                SELECT 1 FROM order_items oi
                JOIN orders o ON o.id = oi.order_id
                JOIN order_slices os ON os.id = oi.slice_id
                WHERE oi.card_id = r.card_id AND o.user_id = r.user_id AND os.status = 'captured'
              ) AS verified
       FROM card_reviews r
       JOIN cards c ON c.id = r.card_id
       JOIN users u ON u.id = r.user_id
       ${filter} ORDER BY r.created_at DESC, r.id LIMIT $3 OFFSET $4`,
      [...params, limit, (page - 1) * limit]
    ),
    query(`SELECT COUNT(*) AS total FROM card_reviews r ${filter}`, params)
  ]);

  return { reviews: list.rows, pagination: buildPagination(count.rows[0].total, page, limit) };
}

/** Returns 'not_found', 'exists' or the new review. */
export async function createCardReview({ cardId, userId, rating, title, comment }) {
  if (!isUuid(cardId)) return 'not_found';
  const card = await query('SELECT 1 FROM cards WHERE id = $1 AND is_active', [cardId]);
  if (card.rowCount === 0) return 'not_found';

  const { rows } = await query(
    `INSERT INTO card_reviews (card_id, user_id, rating, title, comment)
     VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING
     RETURNING id, rating, title, comment, created_at`,
    [cardId, userId, rating, title || null, comment || null]
  );
  return rows[0] || 'exists';
}

// Reviews of the store itself, written from a link shared by the team or by an order.

const PUBLIC_GENERAL_FIELDS = 'id, author_name, rating, comment, image_url, location, created_at';

/** `approved`: true, false or null for both. */
export async function listGeneralReviews({ page: rawPage, limit: rawLimit, approved = true, admin = false } = {}) {
  const page = toPage(rawPage);
  const limit = toLimit(rawLimit);
  const filter = 'WHERE ($1::boolean IS NULL OR is_approved = $1)';
  const [list, count] = await Promise.all([
    query(
      `SELECT ${admin ? '*' : PUBLIC_GENERAL_FIELDS} FROM general_reviews ${filter}
       ORDER BY created_at DESC, id LIMIT $2 OFFSET $3`,
      [approved, limit, (page - 1) * limit]
    ),
    query(`SELECT COUNT(*) AS total FROM general_reviews ${filter}`, [approved])
  ]);
  return { reviews: list.rows, pagination: buildPagination(count.rows[0].total, page, limit) };
}

export async function createGeneralReview(client, data) {
  const clean = (value) => String(value ?? '').trim() || null;
  const { rows } = await client.query(
    `INSERT INTO general_reviews
       (author_name, rating, comment, image_url, location, order_id, review_link_id, user_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING ${PUBLIC_GENERAL_FIELDS}`,
    [
      clean(data.author_name), data.rating, clean(data.comment), clean(data.image_url),
      clean(data.location), data.order_id || null, data.review_link_id || null, data.user_id || null
    ]
  );
  return rows[0];
}

export async function setGeneralReviewApproved(id, isApproved) {
  if (!isUuid(id)) return null;
  const { rows } = await query(
    'UPDATE general_reviews SET is_approved = $2, updated_at = NOW() WHERE id = $1 RETURNING *',
    [id, isApproved]
  );
  return rows[0] || null;
}

export async function createReviewLink({ label, createdBy }) {
  const { rows } = await query(
    'INSERT INTO review_links (label, created_by) VALUES ($1, $2) RETURNING *',
    [String(label || '').trim() || null, createdBy]
  );
  return rows[0];
}

export async function getReviewLinkByToken(token) {
  if (!isUuid(token)) return null;
  const { rows } = await query('SELECT * FROM review_links WHERE token = $1 AND is_active', [token]);
  return rows[0] || null;
}

export async function listReviewLinks() {
  const { rows } = await query('SELECT * FROM review_links ORDER BY created_at DESC');
  return rows;
}

export async function getOrderByReviewToken(token) {
  const { rows } = await query(
    'SELECT id, order_number FROM orders WHERE review_token = $1 AND review_token_used_at IS NULL',
    [token]
  );
  return rows[0] || null;
}

/** Burns the order's link. Null means another request already used it. */
export async function consumeOrderReviewToken(client, token) {
  const { rows } = await client.query(
    `UPDATE orders SET review_token_used_at = NOW()
     WHERE review_token = $1 AND review_token_used_at IS NULL RETURNING id`,
    [token]
  );
  return rows[0]?.id || null;
}
