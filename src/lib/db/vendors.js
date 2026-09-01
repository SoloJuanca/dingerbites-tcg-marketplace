import { query } from './index';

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

export async function createVendor({ userId, displayName, slug }) {
  const { rows } = await query(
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
    'display_name', 'slug', 'status', 'stripe_account_id',
    'charges_enabled', 'payouts_enabled', 'details_submitted',
    'rfc', 'fiscal_name', 'fiscal_address', 'ship_from', 'fee_percent_override'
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

export function canVendorPublish(vendor) {
  if (!vendor) return false;
  if (vendor.is_platform) return true;
  return (
    vendor.status === 'active' &&
    vendor.charges_enabled &&
    vendor.details_submitted &&
    vendor.ship_from &&
    vendor.ship_from.street &&
    vendor.ship_from.city &&
    vendor.ship_from.state &&
    vendor.ship_from.postal_code
  );
}

export async function listVendors({ status, limit = 50, offset = 0 } = {}) {
  let sql = 'SELECT * FROM vendors WHERE is_platform = false';
  const params = [];
  if (status) {
    params.push(status);
    sql += ` AND status = $${params.length}`;
  }
  params.push(limit, offset);
  sql += ` ORDER BY created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`;
  const { rows } = await query(sql, params);
  return rows.map(formatVendor);
}
