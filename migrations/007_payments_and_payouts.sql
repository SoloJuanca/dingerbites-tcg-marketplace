-- One payment per order through Openpay, and what is owed to each seller, paid by SPEI.

-- Rules an admin can change in /admin/payouts. Withholdings start at zero on purpose.
INSERT INTO platform_settings (id) VALUES ('default') ON CONFLICT (id) DO NOTHING;
ALTER TABLE platform_settings
  ADD COLUMN isr_withholding_percent NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (isr_withholding_percent BETWEEN 0 AND 100),
  ADD COLUMN iva_withholding_percent NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (iva_withholding_percent BETWEEN 0 AND 100),
  ADD COLUMN payout_days INT[] NOT NULL DEFAULT '{1,16}',
  ADD COLUMN payout_min_amount NUMERIC(12,2) NOT NULL DEFAULT 100 CHECK (payout_min_amount > 0),
  ADD COLUMN payout_hold_days INT NOT NULL DEFAULT 3 CHECK (payout_hold_days >= 0),
  ADD COLUMN auto_confirm_days INT NOT NULL DEFAULT 15 CHECK (auto_confirm_days > 0),
  ADD COLUMN min_order_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (min_order_amount >= 0);

-- The previous checkout created orders as 'authorized' before anybody paid, and kept their stock
-- reserved forever. None of those could be paid: cancel them and give the stock back.
UPDATE offers o SET reserved_quantity = GREATEST(0, o.reserved_quantity - r.quantity)
FROM (SELECT offer_id, SUM(quantity) AS quantity FROM stock_reservations WHERE status = 'pending' GROUP BY offer_id) r
WHERE r.offer_id = o.id;
UPDATE stock_reservations SET status = 'released' WHERE status = 'pending';
UPDATE order_slices SET status = 'cancelled' WHERE status IN ('pending', 'authorized');

ALTER TABLE orders DROP CONSTRAINT orders_status_check;
UPDATE orders o SET status = CASE
  WHEN EXISTS (SELECT 1 FROM order_slices s WHERE s.order_id = o.id AND s.status = 'captured') THEN 'shipped'
  ELSE 'cancelled' END
WHERE status IN ('pending', 'authorized', 'partially_captured');
ALTER TABLE orders ADD CONSTRAINT orders_status_check
  CHECK (status IN ('pending', 'paid', 'shipped', 'completed', 'cancelled', 'refunded'));

-- Lets a guest open their own order from a link.
ALTER TABLE orders ADD COLUMN access_key TEXT NOT NULL DEFAULT encode(gen_random_bytes(24), 'hex');

-- Slice statuses now mean: pending (unpaid), captured (paid), disputed, refunded, cancelled.
-- Fees and withholdings are fixed at the time of the sale.
ALTER TABLE order_slices
  ADD COLUMN isr_withheld NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN iva_withheld NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN shipping_paid_by TEXT CHECK (shipping_paid_by IN ('platform', 'vendor')),
  ADD COLUMN delivered_by TEXT CHECK (delivered_by IN ('buyer', 'admin', 'auto')),
  ADD COLUMN credited_at TIMESTAMPTZ;

CREATE TABLE payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL UNIQUE REFERENCES orders(id),
  method TEXT NOT NULL CHECK (method IN ('card', 'spei')),
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed', 'expired')),
  provider_id TEXT UNIQUE,
  redirect_url TEXT,
  spei JSONB,                     -- where the buyer has to send the transfer
  error TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  paid_at TIMESTAMPTZ,
  chargeback_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_payments_pending ON payments (expires_at) WHERE status = 'pending';

-- 'unconfirmed': sent to Openpay without a clear answer. 'manual': a person has to send it.
CREATE TABLE refunds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id UUID NOT NULL REFERENCES payments(id),
  slice_id UUID NOT NULL UNIQUE REFERENCES order_slices(id),
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'unconfirmed', 'manual', 'failed', 'done')),
  reason TEXT NOT NULL,
  error TEXT,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE vendor_bank_accounts (
  vendor_id UUID PRIMARY KEY REFERENCES vendors(id) ON DELETE CASCADE,
  clabe TEXT NOT NULL CHECK (clabe ~ '^\d{18}$'),
  holder_name TEXT NOT NULL,
  usable_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),   -- a changed account waits before it gets money
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- pending -> sending (no clear answer yet) -> sent (accepted) -> paid, or failed (money back to the balance).
CREATE TABLE payouts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id UUID NOT NULL REFERENCES vendors(id),
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  provider TEXT NOT NULL CHECK (provider IN ('openpay', 'manual')),
  clabe TEXT NOT NULL,
  holder_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sending', 'sent', 'paid', 'failed')),
  provider_id TEXT UNIQUE,
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  paid_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX idx_payouts_one_open ON payouts (vendor_id) WHERE status IN ('pending', 'sending', 'sent');
CREATE INDEX idx_payouts_created ON payouts (created_at DESC);

-- Every movement of a seller's money. Rows are only added: the balance is their sum.
CREATE TABLE ledger_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id UUID NOT NULL REFERENCES vendors(id),
  slice_id UUID REFERENCES order_slices(id),
  payout_id UUID REFERENCES payouts(id),
  type TEXT NOT NULL CHECK (type IN
    ('sale', 'shipping', 'commission', 'isr', 'iva', 'refund', 'payout', 'payout_return')),
  amount NUMERIC(12,2) NOT NULL CHECK (amount <> 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_ledger_vendor ON ledger_entries (vendor_id, created_at DESC);
-- The same sale is never credited twice, nor the same payout charged or returned twice.
CREATE UNIQUE INDEX idx_ledger_slice ON ledger_entries (slice_id, type) WHERE slice_id IS NOT NULL;
CREATE UNIQUE INDEX idx_ledger_payout ON ledger_entries (payout_id, type) WHERE payout_id IS NOT NULL;

CREATE UNIQUE INDEX idx_disputes_one_open ON disputes (slice_id) WHERE status = 'open';

-- Being approved is enough to sell. vendors.charges_enabled came from Stripe and is no longer used.
CREATE OR REPLACE VIEW sellable_offers AS
  SELECT o.* FROM offers o
  JOIN vendors v ON v.id = o.vendor_id
  WHERE o.is_active AND (v.is_platform OR v.status = 'active');
