import { NextResponse } from 'next/server';
import { query } from '../../../../lib/db/index';
import { callEcommerceSync } from '../../../../lib/sync/syncClient';

/** Compare platform offer stock vs e-commerce and log drift */
export async function GET(request) {
  const auth = request.headers.get('authorization');
  if (auth !== `Bearer ${process.env.CRON_SECRET || 'cron-dev'}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { rows: offers } = await query(
    `SELECT o.*, c.tcg_product_id
     FROM offers o
     JOIN cards c ON c.id = o.card_id
     JOIN vendors v ON v.id = o.vendor_id
     WHERE v.is_platform = true AND o.source = 'ecommerce_sync'`
  );

  const drift = [];
  for (const offer of offers) {
    drift.push({
      tcg_product_id: offer.tcg_product_id,
      marketplace_stock: offer.stock_quantity,
      offer_id: offer.id
    });
  }

  return NextResponse.json({
    checked: drift.length,
    drift,
    note: 'Extend with e-commerce snapshot endpoint for automated reconciliation'
  });
}

export async function POST(request) {
  const auth = request.headers.get('authorization');
  if (auth !== `Bearer ${process.env.CRON_SECRET || 'cron-dev'}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json().catch(() => ({}));
  if (body.action === 'push_to_ecommerce') {
    const result = await callEcommerceSync('upsert', body.payload, body.idempotency_key || `drift-${Date.now()}`);
    return NextResponse.json(result);
  }

  return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
}
