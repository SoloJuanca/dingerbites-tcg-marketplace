import { NextResponse } from 'next/server';
import { authenticateUser } from '../../../../lib/auth';
import { getPlatformVendor, getVendorById, canVendorPublish } from '../../../../lib/db/vendors';
import { getOfferById, allocateOffersForQuantity, reserveAllocations } from '../../../../lib/db/offers';
import { createOrder } from '../../../../lib/db/orders';
import { quoteShipment, defaultTcgPackage } from '../../../../lib/envia';
import {
  calculateApplicationFee,
  estimateStripeFee,
  createPlatformPaymentIntent,
  createVendorDirectCharge
} from '../../../../lib/stripeConnect';
import { callEcommerceSync } from '../../../../lib/sync/syncClient';
import { isStripeConfigured } from '../../../../lib/stripeServer';
import crypto from 'crypto';

const AUTH_TTL_MS = 6 * 24 * 60 * 60 * 1000;

export async function POST(request) {
  if (!isStripeConfigured()) {
    return NextResponse.json({ error: 'Stripe no configurado' }, { status: 503 });
  }

  const user = await authenticateUser(request);
  const body = await request.json();
  const { items, shipping_address, customer_email, customer_name } = body;

  if (!items?.length || !shipping_address) {
    return NextResponse.json({ error: 'Items y dirección requeridos' }, { status: 400 });
  }

  const checkoutId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + AUTH_TTL_MS);
  const platformVendor = await getPlatformVendor();
  const slicesMap = new Map();

  try {
    for (const line of items) {
      const offer = await getOfferById(line.offer_id);
      const vendor = offer && (await getVendorById(offer.vendor_id));
      if (!offer?.is_active || !canVendorPublish(vendor)) {
        return NextResponse.json({ error: 'Una de las cartas ya no está a la venta' }, { status: 409 });
      }
      if (!Number.isInteger(line.quantity) || line.quantity < 1) {
        return NextResponse.json({ error: 'Cantidad inválida' }, { status: 400 });
      }
      const key = vendor.id;
      if (!slicesMap.has(key)) {
        slicesMap.set(key, {
          vendor_id: vendor.id,
          is_platform: vendor.is_platform,
          stripe_account_id: vendor.stripe_account_id,
          ship_from: vendor.ship_from,
          subtotal: 0,
          shipping_amount: 0,
          items: []
        });
      }

      const slice = slicesMap.get(key);
      const lineTotal = Number(offer.price) * Number(line.quantity);
      slice.subtotal += lineTotal;
      slice.items.push({
        offer_id: offer.id,
        card_id: offer.card_id,
        card_name: line.card_name || 'TCG Card',
        condition: offer.condition,
        language: offer.language,
        finish: offer.printing,
        quantity: line.quantity,
        unit_price: offer.price,
        line_total: lineTotal
      });
    }

    for (const slice of slicesMap.values()) {
      const quote = await quoteShipment({
        origin: slice.ship_from || platformVendor.ship_from || shipping_address,
        destination: shipping_address,
        packages: defaultTcgPackage()
      });
      slice.shipping_amount = quote.quotes?.[0]?.price || 89;
    }

    const allocations = [];
    for (const line of items) {
      allocations.push({ offer: await getOfferById(line.offer_id), quantity: line.quantity });
    }
    await reserveAllocations(checkoutId, allocations, expiresAt);

    for (const line of items) {
      const offer = await getOfferById(line.offer_id);
      const vendor = await getVendorById(offer.vendor_id);
      if (vendor.is_platform) {
        await callEcommerceSync(
          'reserve',
          { tcg_product_id: line.tcg_product_id, quantity: line.quantity },
          `${checkoutId}-reserve-${offer.id}`
        );
      }
    }

    const paymentIntents = [];
    const slicePayloads = [];
    let orderSubtotal = 0;
    let orderShipping = 0;

    for (const slice of slicesMap.values()) {
      const applicationFee = slice.is_platform ? 0 : calculateApplicationFee(slice.subtotal);
      const sliceTotal = slice.subtotal + slice.shipping_amount;
      const stripeFee = slice.is_platform
        ? estimateStripeFee(sliceTotal)
        : estimateStripeFee(sliceTotal);

      let pi;
      if (slice.is_platform) {
        pi = await createPlatformPaymentIntent({
          amount: sliceTotal,
          metadata: { checkout_id: checkoutId, vendor_id: slice.vendor_id }
        });
      } else {
        pi = await createVendorDirectCharge({
          amount: sliceTotal,
          applicationFeeAmount: applicationFee,
          stripeAccountId: slice.stripe_account_id,
          metadata: { checkout_id: checkoutId, vendor_id: slice.vendor_id }
        });
      }

      paymentIntents.push({
        id: pi.id,
        client_secret: pi.client_secret,
        vendor_id: slice.vendor_id,
        is_platform: slice.is_platform,
        amount: sliceTotal
      });

      slicePayloads.push({
        vendor_id: slice.vendor_id,
        is_platform: slice.is_platform,
        subtotal: slice.subtotal,
        shipping_amount: slice.shipping_amount,
        application_fee: applicationFee,
        stripe_fee_estimate: stripeFee,
        total: sliceTotal,
        payment_intent_id: pi.id,
        status: 'authorized',
        ship_by_at: new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString(),
        items: slice.items
      });

      orderSubtotal += slice.subtotal;
      orderShipping += slice.shipping_amount;
    }

    const { order, slices } = await createOrder({
      user_id: user?.id || null,
      status: 'authorized',
      subtotal: orderSubtotal,
      shipping_total: orderShipping,
      total: orderSubtotal + orderShipping,
      customer_email: customer_email || user?.email,
      customer_name,
      shipping_address,
      slices: slicePayloads
    });

    return NextResponse.json({
      checkout_id: checkoutId,
      order_id: order.id,
      order_number: order.order_number,
      payment_intents: paymentIntents,
      total: order.total
    });
  } catch (error) {
    console.error('Checkout error:', error);
    if (error.code === 'INSUFFICIENT_STOCK') {
      return NextResponse.json({ error: 'Stock insuficiente' }, { status: 409 });
    }
    return NextResponse.json({ error: error.message || 'Error en checkout' }, { status: 500 });
  }
}
