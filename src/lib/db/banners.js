import { query, isUuid } from './index';

const FIELDS = [
  'title', 'subtitle', 'image_url', 'mobile_image_url', 'cta_label', 'cta_url',
  'is_active', 'sort_order', 'starts_at', 'ends_at'
];

function normalizeField(field, value) {
  if (field === 'is_active') return value !== false;
  if (field === 'sort_order') return Math.trunc(Number(value)) || 0;
  if (field === 'starts_at' || field === 'ends_at') return value || null;
  return String(value ?? '').trim();
}

export async function listBanners({ onlyVisible = false } = {}) {
  const where = onlyVisible
    ? `WHERE is_active AND (starts_at IS NULL OR starts_at <= NOW()) AND (ends_at IS NULL OR ends_at >= NOW())`
    : '';
  const { rows } = await query(`SELECT * FROM home_banners ${where} ORDER BY sort_order, created_at DESC`);
  return rows;
}

export async function createBanner(data) {
  const { rows } = await query(
    `INSERT INTO home_banners (${FIELDS.join(', ')})
     VALUES (${FIELDS.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING *`,
    FIELDS.map((field) => normalizeField(field, data[field]))
  );
  return rows[0];
}

export async function updateBanner(id, changes) {
  if (!isUuid(id)) return null;
  const fields = FIELDS.filter((field) => changes[field] !== undefined);
  const assignments = fields.map((field, i) => `${field} = $${i + 2}`);
  const { rows } = await query(
    `UPDATE home_banners SET ${[...assignments, 'updated_at = NOW()'].join(', ')}
     WHERE id = $1 RETURNING *`,
    [id, ...fields.map((field) => normalizeField(field, changes[field]))]
  );
  return rows[0] || null;
}

export async function deleteBanner(id) {
  if (!isUuid(id)) return false;
  const { rowCount } = await query('DELETE FROM home_banners WHERE id = $1', [id]);
  return rowCount > 0;
}
