import { query } from './index';

function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

export async function getCardById(id) {
  const { rows } = await query('SELECT * FROM cards WHERE id = $1', [id]);
  return rows[0] || null;
}

export async function getCardBySlug(slug) {
  const { rows } = await query('SELECT * FROM cards WHERE slug = $1', [slug]);
  return rows[0] || null;
}

export async function getCardByTcgProductId(tcgProductId) {
  const { rows } = await query(
    'SELECT * FROM cards WHERE tcg_product_id = $1',
    [Number(tcgProductId)]
  );
  return rows[0] || null;
}

export async function upsertCard(data) {
  const slug = data.slug || `${slugify(data.name)}-${data.tcg_product_id}`;
  const { rows } = await query(
    `INSERT INTO cards (
      tcg_product_id, tcg_category_id, tcg_group_id, tcg_category_name,
      tcg_group_name, name, slug, image_url, market_price_usd, market_price_mxn
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
    ON CONFLICT (tcg_product_id) DO UPDATE SET
      tcg_category_id = EXCLUDED.tcg_category_id,
      tcg_group_id = EXCLUDED.tcg_group_id,
      tcg_category_name = EXCLUDED.tcg_category_name,
      tcg_group_name = EXCLUDED.tcg_group_name,
      name = EXCLUDED.name,
      image_url = COALESCE(EXCLUDED.image_url, cards.image_url),
      market_price_usd = COALESCE(EXCLUDED.market_price_usd, cards.market_price_usd),
      market_price_mxn = COALESCE(EXCLUDED.market_price_mxn, cards.market_price_mxn),
      updated_at = NOW()
    RETURNING *`,
    [
      Number(data.tcg_product_id),
      data.tcg_category_id ? Number(data.tcg_category_id) : null,
      data.tcg_group_id ? Number(data.tcg_group_id) : null,
      data.tcg_category_name || null,
      data.tcg_group_name || null,
      data.name,
      slug,
      data.image_url || null,
      data.market_price_usd || null,
      data.market_price_mxn || null
    ]
  );
  return rows[0];
}

export async function getCardWithOffers(slugOrId) {
  const card = slugOrId.includes('-')
    ? await getCardBySlug(slugOrId)
    : await getCardById(slugOrId);

  if (!card) return null;

  const { rows: offers } = await query(
    `SELECT o.*, v.display_name AS vendor_name, v.slug AS vendor_slug, v.is_platform
     FROM offers o
     JOIN vendors v ON v.id = o.vendor_id
     WHERE o.card_id = $1 AND o.is_active = true AND (o.stock_quantity - o.reserved_quantity) > 0
     ORDER BY v.is_platform DESC, o.price ASC`,
    [card.id]
  );

  return { ...card, offers };
}

export async function listCardSlugs(limit) {
  const { rows } = await query(
    'SELECT slug, updated_at FROM cards WHERE is_active ORDER BY updated_at DESC LIMIT $1',
    [limit]
  );
  return rows;
}
