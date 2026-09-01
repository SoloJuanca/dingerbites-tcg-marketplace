-- Dingerbites TCG Marketplace - Initial Schema
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";
CREATE EXTENSION IF NOT EXISTS "unaccent";

-- Users
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  phone TEXT,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'vendor', 'admin', 'superadmin')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  is_verified BOOLEAN NOT NULL DEFAULT false,
  terms_accepted_at TIMESTAMPTZ,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_email ON users (email);
CREATE INDEX IF NOT EXISTS idx_users_role ON users (role);

-- Platform vendor (Dingerbites) - singleton row
CREATE TABLE IF NOT EXISTS platform_settings (
  id TEXT PRIMARY KEY DEFAULT 'default',
  platform_vendor_id UUID,
  platform_fee_percent NUMERIC(5,2) NOT NULL DEFAULT 10.00,
  ship_from JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Vendors
CREATE TABLE IF NOT EXISTS vendors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending_kyc' CHECK (status IN ('pending_kyc', 'active', 'suspended')),
  is_platform BOOLEAN NOT NULL DEFAULT false,
  stripe_account_id TEXT,
  charges_enabled BOOLEAN NOT NULL DEFAULT false,
  payouts_enabled BOOLEAN NOT NULL DEFAULT false,
  details_submitted BOOLEAN NOT NULL DEFAULT false,
  rfc TEXT,
  fiscal_name TEXT,
  fiscal_address JSONB,
  ship_from JSONB,
  fee_percent_override NUMERIC(5,2),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_vendors_user_id ON vendors (user_id);
CREATE INDEX IF NOT EXISTS idx_vendors_status ON vendors (status);
CREATE INDEX IF NOT EXISTS idx_vendors_stripe ON vendors (stripe_account_id);

-- TCG Cards (canonical catalog)
CREATE TABLE IF NOT EXISTS cards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tcg_product_id BIGINT NOT NULL UNIQUE,
  tcg_category_id BIGINT,
  tcg_group_id BIGINT,
  tcg_category_name TEXT,
  tcg_group_name TEXT,
  name TEXT NOT NULL,
  name_normalized TEXT,
  slug TEXT NOT NULL UNIQUE,
  image_url TEXT,
  market_price_usd NUMERIC(12,4),
  market_price_mxn NUMERIC(12,2),
  search_blob TEXT,
  search_vector TSVECTOR,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cards_tcg_product_id ON cards (tcg_product_id);
CREATE INDEX IF NOT EXISTS idx_cards_tcg_group ON cards (tcg_group_id);
CREATE INDEX IF NOT EXISTS idx_cards_tcg_category ON cards (tcg_category_id);
CREATE INDEX IF NOT EXISTS idx_cards_search_vector ON cards USING GIN (search_vector);
CREATE INDEX IF NOT EXISTS idx_cards_name_trgm ON cards USING GIN (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_cards_group_trgm ON cards USING GIN (tcg_group_name gin_trgm_ops);

-- Offers (vendor listings per card)
CREATE TABLE IF NOT EXISTS offers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  card_id UUID NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  vendor_id UUID NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
  condition TEXT NOT NULL DEFAULT 'NM' CHECK (condition IN ('NM', 'LP', 'MP', 'HP', 'DM', 'SEALED', 'OPENED')),
  language TEXT NOT NULL DEFAULT 'EN',
  finish TEXT NOT NULL DEFAULT 'normal' CHECK (finish IN ('normal', 'foil', 'reverse_holo')),
  price NUMERIC(12,2) NOT NULL,
  stock_quantity INT NOT NULL DEFAULT 0,
  reserved_quantity INT NOT NULL DEFAULT 0,
  source TEXT NOT NULL DEFAULT 'vendor' CHECK (source IN ('vendor', 'ecommerce_sync')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (card_id, vendor_id, condition, language, finish)
);

CREATE INDEX IF NOT EXISTS idx_offers_card_id ON offers (card_id);
CREATE INDEX IF NOT EXISTS idx_offers_vendor_id ON offers (vendor_id);
CREATE INDEX IF NOT EXISTS idx_offers_price ON offers (price);
CREATE INDEX IF NOT EXISTS idx_offers_available ON offers (card_id, price) WHERE is_active = true AND stock_quantity > reserved_quantity;

-- Stock reservations
CREATE TABLE IF NOT EXISTS stock_reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  checkout_id TEXT NOT NULL,
  offer_id UUID NOT NULL REFERENCES offers(id) ON DELETE CASCADE,
  quantity INT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'committed', 'released', 'expired')),
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_stock_reservations_checkout ON stock_reservations (checkout_id);
CREATE INDEX IF NOT EXISTS idx_stock_reservations_offer ON stock_reservations (offer_id);
CREATE INDEX IF NOT EXISTS idx_stock_reservations_expires ON stock_reservations (expires_at) WHERE status = 'pending';

-- Sync events (idempotency with e-commerce)
CREATE TABLE IF NOT EXISTS sync_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key TEXT NOT NULL UNIQUE,
  direction TEXT NOT NULL CHECK (direction IN ('from_ecommerce', 'to_ecommerce')),
  action TEXT NOT NULL CHECK (action IN ('reserve', 'commit', 'release', 'upsert')),
  tcg_product_id BIGINT,
  payload JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processed', 'failed')),
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_sync_events_tcg ON sync_events (tcg_product_id);

-- Orders
CREATE TABLE IF NOT EXISTS orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number TEXT NOT NULL UNIQUE,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'authorized', 'partially_captured', 'completed', 'cancelled', 'refunded')),
  subtotal NUMERIC(12,2) NOT NULL DEFAULT 0,
  shipping_total NUMERIC(12,2) NOT NULL DEFAULT 0,
  total NUMERIC(12,2) NOT NULL DEFAULT 0,
  customer_email TEXT,
  customer_name TEXT,
  shipping_address JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_orders_user ON orders (user_id);
CREATE INDEX IF NOT EXISTS idx_orders_number ON orders (order_number);

-- Order slices (one per vendor/platform)
CREATE TABLE IF NOT EXISTS order_slices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  vendor_id UUID NOT NULL REFERENCES vendors(id),
  is_platform BOOLEAN NOT NULL DEFAULT false,
  subtotal NUMERIC(12,2) NOT NULL DEFAULT 0,
  shipping_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  application_fee NUMERIC(12,2) NOT NULL DEFAULT 0,
  stripe_fee_estimate NUMERIC(12,2) NOT NULL DEFAULT 0,
  total NUMERIC(12,2) NOT NULL DEFAULT 0,
  payment_intent_id TEXT,
  charge_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN (
    'pending', 'authorized', 'captured', 'cancelled', 'refunded', 'disputed'
  )),
  ship_by_at TIMESTAMPTZ,
  shipped_at TIMESTAMPTZ,
  captured_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  payout_eligible_at TIMESTAMPTZ,
  payout_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_order_slices_order ON order_slices (order_id);
CREATE INDEX IF NOT EXISTS idx_order_slices_vendor ON order_slices (vendor_id);
CREATE INDEX IF NOT EXISTS idx_order_slices_pi ON order_slices (payment_intent_id);

-- Order items
CREATE TABLE IF NOT EXISTS order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  slice_id UUID NOT NULL REFERENCES order_slices(id) ON DELETE CASCADE,
  offer_id UUID NOT NULL REFERENCES offers(id),
  card_id UUID NOT NULL REFERENCES cards(id),
  card_name TEXT NOT NULL,
  condition TEXT NOT NULL,
  language TEXT NOT NULL,
  finish TEXT NOT NULL,
  quantity INT NOT NULL,
  unit_price NUMERIC(12,2) NOT NULL,
  line_total NUMERIC(12,2) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items (order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_slice ON order_items (slice_id);

-- Shipments
CREATE TABLE IF NOT EXISTS shipments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slice_id UUID NOT NULL REFERENCES order_slices(id) ON DELETE CASCADE,
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  vendor_id UUID NOT NULL REFERENCES vendors(id),
  origin JSONB NOT NULL,
  destination JSONB NOT NULL,
  envia_quote_id TEXT,
  envia_shipment_id TEXT,
  tracking_number TEXT,
  carrier TEXT,
  label_url TEXT,
  shipping_cost NUMERIC(12,2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'label_created', 'in_transit', 'delivered', 'failed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_shipments_slice ON shipments (slice_id);
CREATE INDEX IF NOT EXISTS idx_shipments_tracking ON shipments (tracking_number);

-- Disputes
CREATE TABLE IF NOT EXISTS disputes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slice_id UUID NOT NULL REFERENCES order_slices(id) ON DELETE CASCADE,
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  opened_by TEXT NOT NULL CHECK (opened_by IN ('buyer', 'admin')),
  opened_by_user_id UUID REFERENCES users(id),
  reason TEXT NOT NULL CHECK (reason IN ('not_shipped', 'damaged', 'not_received', 'other')),
  description TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved_refund', 'resolved_release', 'rejected')),
  resolution_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_disputes_slice ON disputes (slice_id);

-- Cart items (server-side optional)
CREATE TABLE IF NOT EXISTS cart_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  offer_id UUID NOT NULL REFERENCES offers(id) ON DELETE CASCADE,
  quantity INT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, offer_id)
);

-- Audit log
CREATE TABLE IF NOT EXISTS security_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type TEXT NOT NULL,
  result TEXT,
  actor_user_id UUID,
  actor_email TEXT,
  ip TEXT,
  user_agent TEXT,
  request_id TEXT,
  details JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Trigger to update search_vector on cards
CREATE OR REPLACE FUNCTION cards_search_vector_update() RETURNS trigger AS $$
BEGIN
  NEW.name_normalized := lower(unaccent(COALESCE(NEW.name, '')));
  NEW.search_blob := lower(unaccent(
    COALESCE(NEW.name, '') || ' ' ||
    COALESCE(NEW.tcg_group_name, '') || ' ' ||
    COALESCE(NEW.tcg_category_name, '')
  ));
  NEW.search_vector :=
    setweight(to_tsvector('simple', unaccent(COALESCE(NEW.name, ''))), 'A') ||
    setweight(to_tsvector('simple', unaccent(COALESCE(NEW.tcg_group_name, ''))), 'B') ||
    setweight(to_tsvector('simple', unaccent(COALESCE(NEW.tcg_category_name, ''))), 'C');
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS cards_search_vector_trigger ON cards;
CREATE TRIGGER cards_search_vector_trigger
  BEFORE INSERT OR UPDATE ON cards
  FOR EACH ROW EXECUTE FUNCTION cards_search_vector_update();
