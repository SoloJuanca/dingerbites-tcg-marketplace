import { NextResponse, after } from 'next/server';
import { verifySyncSignature } from '../../../../../lib/sync/syncClient';
import { getSyncEventByKey, recordSyncEvent } from '../../../../../lib/db/syncEvents';
import { getCardByTcgProductId, upsertCard } from '../../../../../lib/db/cards';
import { getPlatformVendor } from '../../../../../lib/db/vendors';
import { upsertPlatformOfferFromSync, reserveOfferStock, releaseOfferStock, commitOfferStock } from '../../../../../lib/db/offers';
import { getAvailableStock } from '../../../../../lib/db/savedCards';
import { notifyIfRestocked } from '../../../../../lib/stockAlerts';
import { withTransaction, query } from '../../../../../lib/db/index';

function mapEcommerceCondition(condition) {
  const map = {
    'nuevo sellado': 'SEALED',
    'nuevo abierto': 'OPENED',
    'segunda mano': 'LP'
  };
  return map[String(condition || '').toLowerCase()] || 'NM';
}

export async function POST(request) {
  const rawBody = await request.text();
  const verification = verifySyncSignature(request, rawBody);
  if (!verification.valid) {
    return NextResponse.json({ error: verification.error }, { status: 401 });
  }

  const existing = await getSyncEventByKey(verification.idempotencyKey);
  if (existing) {
    return NextResponse.json({ ok: true, duplicate: true });
  }

  const body = JSON.parse(rawBody);
  const { action, tcg_product_id, quantity, condition, price, name, image_url, tcg_category_id, tcg_group_id, tcg_category_name, tcg_group_name } = body;

  try {
    if (action === 'upsert') {
      const platformVendor = await getPlatformVendor();
      let card = await getCardByTcgProductId(tcg_product_id);
      if (!card) {
        card = await upsertCard({
          tcg_product_id,
          tcg_category_id,
          tcg_group_id,
          tcg_category_name,
          tcg_group_name,
          name,
          image_url
        });
      }
      const previousStock = await getAvailableStock(card.id);
      await upsertPlatformOfferFromSync({
        cardId: card.id,
        vendorId: platformVendor.id,
        condition: mapEcommerceCondition(condition),
        language: 'EN',
        finish: 'normal',
        price: price || 0,
        stockQuantity: quantity || 0
      });
      after(() => notifyIfRestocked(card, previousStock));
    }

    if (action === 'reserve' || action === 'commit' || action === 'release') {
      const platformVendor = await getPlatformVendor();
      const card = await getCardByTcgProductId(tcg_product_id);
      if (!card) {
        return NextResponse.json({ error: 'Card not found' }, { status: 404 });
      }

      const { rows } = await query(
        `SELECT * FROM offers WHERE card_id = $1 AND vendor_id = $2 AND source = 'ecommerce_sync' LIMIT 1`,
        [card.id, platformVendor.id]
      );
      const offer = rows[0];
      if (!offer) {
        return NextResponse.json({ error: 'Offer not found' }, { status: 404 });
      }

      await withTransaction(async (client) => {
        if (action === 'reserve') await reserveOfferStock(client, offer.id, quantity);
        if (action === 'release') await releaseOfferStock(client, offer.id, quantity);
        if (action === 'commit') await commitOfferStock(client, offer.id, quantity);
      });
    }

    await recordSyncEvent({
      idempotencyKey: verification.idempotencyKey,
      direction: 'from_ecommerce',
      action,
      tcgProductId: tcg_product_id,
      payload: body
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error.code === 'INSUFFICIENT_STOCK') {
      return NextResponse.json({ error: 'Insufficient stock' }, { status: 409 });
    }
    console.error('Sync error:', error);
    return NextResponse.json({ error: 'Sync failed' }, { status: 500 });
  }
}
