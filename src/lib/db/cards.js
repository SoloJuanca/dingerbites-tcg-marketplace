import { query, isUuid } from './index';
import { addPrintings } from './catalog';
import { cardSlug } from '../cardSlug';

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
  const slug = data.slug || cardSlug(data.name, data.tcg_product_id);
  const { rows } = await query(
    `INSERT INTO cards (
      tcg_product_id, tcg_category_id, tcg_group_id, tcg_category_name,
      tcg_group_name, name, slug, image_url
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
    ON CONFLICT (tcg_product_id) DO UPDATE SET
      tcg_category_id = COALESCE(EXCLUDED.tcg_category_id, cards.tcg_category_id),
      tcg_group_id = COALESCE(EXCLUDED.tcg_group_id, cards.tcg_group_id),
      tcg_category_name = COALESCE(EXCLUDED.tcg_category_name, cards.tcg_category_name),
      tcg_group_name = COALESCE(EXCLUDED.tcg_group_name, cards.tcg_group_name),
      name = EXCLUDED.name,
      image_url = COALESCE(EXCLUDED.image_url, cards.image_url),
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
      data.image_url || null
    ]
  );
  return rows[0];
}

export async function getCardWithOffers(slugOrId) {
  const card = !isUuid(slugOrId)
    ? await getCardBySlug(slugOrId)
    : await getCardById(slugOrId);

  if (!card) return null;

  const { rows: offers } = await query(
    `SELECT o.*, v.display_name AS vendor_name, v.slug AS vendor_slug, v.is_platform
     FROM sellable_offers o
     JOIN vendors v ON v.id = o.vendor_id
     WHERE o.card_id = $1 AND (o.stock_quantity - o.reserved_quantity) > 0
     ORDER BY v.is_platform DESC, o.price ASC`,
    [card.id]
  );

  return { ...(await addPrintings(card)), offers };
}

/** Only cards someone has listed: the rest of the catalog would be thousands of empty pages. */
export async function listCardSlugs(limit) {
  const { rows } = await query(
    `SELECT slug, updated_at FROM cards
     WHERE is_active AND id IN (SELECT card_id FROM sellable_offers)
     ORDER BY updated_at DESC LIMIT $1`,
    [limit]
  );
  return rows;
}
