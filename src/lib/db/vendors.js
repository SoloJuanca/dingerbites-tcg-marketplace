import { query, withTransaction, isUuid, toPage, toLimit, buildPagination } from './index';
import { EDITABLE_STATUSES, REVIEW_ACTIONS } from '../vendorApplication';

function formatVendor(row) {
  if (!row) return null;
  return {
    id: row.id,
    user_id: row.user_id,
    display_name: row.display_name,
    slug: row.slug,
    status: row.status,
    is_platform: row.is_platform,
    stripe_account_id: row.stripe_account_id,
    charges_enabled: row.charges_enabled,
    payouts_enabled: row.payouts_enabled,
    details_submitted: row.details_submitted,
    rfc: row.rfc,
    fiscal_name: row.fiscal_name,
    fiscal_address: row.fiscal_address,
    ship_from: row.ship_from,
    fee_percent_override: row.fee_percent_override,
    contact_phone: row.contact_phone,
    about: row.about,
    links: row.links,
    inventory_photos: row.inventory_photos,
    submitted_at: row.submitted_at,
    review_note: row.review_note,
    max_active_offers: row.max_active_offers,
    max_offer_price: row.max_offer_price,
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

export async function getPlatformVendor() {
  const { rows } = await query(
    `SELECT v.* FROM vendors v
     JOIN platform_settings ps ON ps.platform_vendor_id = v.id
     WHERE ps.id = 'default' LIMIT 1`
  );
  return formatVendor(rows[0]);
}

export async function getVendorById(id) {
  if (!isUuid(id)) return null;
  const { rows } = await query('SELECT * FROM vendors WHERE id = $1', [id]);
  return formatVendor(rows[0]);
}

export async function getVendorByUserId(userId) {
  const { rows } = await query('SELECT * FROM vendors WHERE user_id = $1', [userId]);
  return formatVendor(rows[0]);
}

export async function getVendorBySlug(slug) {
  const { rows } = await query('SELECT * FROM vendors WHERE slug = $1', [slug]);
  return formatVendor(rows[0]);
}

export async function createVendor({ userId, displayName, slug }, client = { query }) {
  const { rows } = await client.query(
    `INSERT INTO vendors (user_id, display_name, slug, status)
     VALUES ($1, $2, $3, 'pending_kyc')
     RETURNING *`,
    [userId, displayName, slug]
  );
  return formatVendor(rows[0]);
}

export async function updateVendor(id, updates) {
  const fields = [];
  const values = [];
  let idx = 1;
  const allowed = [
    'display_name', 'contact_phone', 'about', 'links', 'stripe_account_id',
    'charges_enabled', 'payouts_enabled', 'details_submitted',
    'rfc', 'fiscal_name', 'ship_from'
  ];

  for (const key of allowed) {
    if (updates[key] !== undefined) {
      fields.push(`${key} = $${idx}`);
      values.push(updates[key]);
      idx += 1;
    }
  }

  if (fields.length === 0) return getVendorById(id);
  fields.push('updated_at = NOW()');
  values.push(id);

  const { rows } = await query(
    `UPDATE vendors SET ${fields.join(', ')} WHERE id = $${idx} RETURNING *`,
    values
  );
  return formatVendor(rows[0]);
}

/** Updates the application only while the seller may still edit it. Returns null if it is locked. */
export async function updateApplication(id, changes) {
  const keys = Object.keys(changes);
  if (keys.length === 0) return getVendorById(id);
  const { rows } = await query(
    `UPDATE vendors SET ${keys.map((key, i) => `${key} = $${i + 3}`).join(', ')}, updated_at = NOW()
     WHERE id = $1 AND status = ANY($2) RETURNING *`,
    [id, EDITABLE_STATUSES, ...Object.values(changes)]
  );
  return formatVendor(rows[0]);
}

/** Returns null when the application is locked or already has the maximum of photos. */
export async function addInventoryPhoto(id, url, max) {
  const { rows } = await query(
    `UPDATE vendors SET inventory_photos = array_append(inventory_photos, $2), updated_at = NOW()
     WHERE id = $1 AND status = ANY($3) AND cardinality(inventory_photos) < $4 RETURNING *`,
    [id, url, EDITABLE_STATUSES, max]
  );
  return formatVendor(rows[0]);
}

export async function removeInventoryPhoto(id, url) {
  const { rows } = await query(
    `UPDATE vendors SET inventory_photos = array_remove(inventory_photos, $2), updated_at = NOW()
     WHERE id = $1 AND status = ANY($3) AND $2 = ANY(inventory_photos) RETURNING *`,
    [id, url, EDITABLE_STATUSES]
  );
  return formatVendor(rows[0]);
}

const addReview = (client, vendorId, actorUserId, action, note = null) =>
  client.query(
    'INSERT INTO vendor_reviews (vendor_id, actor_user_id, action, note) VALUES ($1, $2, $3, $4)',
    [vendorId, actorUserId, action, note]
  );

export async function submitApplication(id, userId) {
  return withTransaction(async (client) => {
    const { rows } = await client.query(
      `UPDATE vendors SET status = 'in_review', submitted_at = NOW(), updated_at = NOW()
       WHERE id = $1 AND NOT is_platform AND status = ANY($2) RETURNING *`,
      [id, EDITABLE_STATUSES]
    );
    if (!rows[0]) return null;
    await addReview(client, id, userId, 'submit');
    return formatVendor(rows[0]);
  });
}

/** Applies an admin decision. Returns null if the seller is not in a status that allows it. */
export async function reviewVendor(id, { action, note, limits = {}, adminUserId }) {
  const rule = REVIEW_ACTIONS[action];
  if (!rule || !isUuid(id)) return null;
  return withTransaction(async (client) => {
    const keys = Object.keys(limits);
    const { rows } = await client.query(
      `UPDATE vendors SET status = $2,
         review_note = CASE WHEN $4 THEN review_note ELSE $3 END,
         ${keys.map((key, i) => `${key} = $${i + 6},`).join(' ')} updated_at = NOW()
       WHERE id = $1 AND NOT is_platform AND status = ANY($5) RETURNING *`,
      [id, rule.to, note || null, action === 'limits', rule.from, ...Object.values(limits)]
    );
    if (!rows[0]) return null;
    await addReview(client, id, adminUserId, action, note || null);
    return formatVendor(rows[0]);
  });
}

/** Turns an account into a seller that still has to be approved. Safe to call twice. */
export async function becomeVendor(user, client) {
  const name = `${user.first_name} ${user.last_name}`.trim();
  const base = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
  await client.query(
    `INSERT INTO vendors (user_id, display_name, slug) VALUES ($1, $2, $3) ON CONFLICT (user_id) DO NOTHING`,
    [user.id, name, `${base || 'vendedor'}-${Date.now().toString(36)}`]
  );
  await client.query(
    `UPDATE users SET role = 'vendor', updated_at = NOW() WHERE id = $1 AND role = 'user'`,
    [user.id]
  );
}

export function canVendorPublish(vendor) {
  if (!vendor) return false;
  if (vendor.is_platform) return true;
  return Boolean(vendor.status === 'active' && vendor.charges_enabled && vendor.ship_from?.postal_code);
}

export async function listVendors({ status, page: rawPage, limit: rawLimit } = {}) {
  const page = toPage(rawPage);
  const limit = toLimit(rawLimit, 50);
  const [list, counts] = await Promise.all([
    query(
      `SELECT v.*, u.email,
              (SELECT COUNT(*) FROM offers o
               WHERE o.vendor_id = v.id AND o.is_active AND o.stock_quantity > 0) AS active_offers
       FROM vendors v JOIN users u ON u.id = v.user_id
       WHERE NOT v.is_platform AND ($1::text IS NULL OR v.status = $1)
       ORDER BY COALESCE(v.submitted_at, v.created_at) DESC, v.id
       LIMIT $2 OFFSET $3`,
      [status || null, limit, (page - 1) * limit]
    ),
    query('SELECT status, COUNT(*) AS count FROM vendors WHERE NOT is_platform GROUP BY status')
  ]);
  const byStatus = Object.fromEntries(counts.rows.map((row) => [row.status, row.count]));
  const total = status ? byStatus[status] || 0 : counts.rows.reduce((sum, row) => sum + row.count, 0);
  return {
    vendors: list.rows.map((row) => ({ ...formatVendor(row), email: row.email, active_offers: row.active_offers })),
    counts: byStatus,
    pagination: buildPagination(total, page, limit)
  };
}

export async function listVendorReviews(vendorId) {
  const { rows } = await query(
    `SELECT r.id, r.action, r.note, r.created_at, u.email AS actor_email
     FROM vendor_reviews r LEFT JOIN users u ON u.id = r.actor_user_id
     WHERE r.vendor_id = $1 ORDER BY r.created_at DESC, r.id`,
    [vendorId]
  );
  return rows;
}
