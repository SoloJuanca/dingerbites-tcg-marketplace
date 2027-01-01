-- Phase 1: account security and seller review.

-- Email confirmation. Only the SHA-256 of the token is stored.
ALTER TABLE users
  ADD COLUMN email_verification_token_hash TEXT,
  ADD COLUMN email_verification_expires_at TIMESTAMPTZ;

CREATE UNIQUE INDEX idx_users_verification_token
  ON users (email_verification_token_hash) WHERE email_verification_token_hash IS NOT NULL;

-- Attempt counters shared by every server. Keys are hashed: no emails or IPs in the open.
CREATE TABLE rate_limits (
  key_hash TEXT PRIMARY KEY,
  count INT NOT NULL,
  reset_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX idx_rate_limits_reset ON rate_limits (reset_at);

-- pending_kyc: filling in the application. Only an admin moves a seller to 'active'.
ALTER TABLE vendors DROP CONSTRAINT vendors_status_check;
ALTER TABLE vendors ADD CONSTRAINT vendors_status_check
  CHECK (status IN ('pending_kyc', 'in_review', 'active', 'rejected', 'suspended'));

ALTER TABLE vendors
  ADD COLUMN contact_phone TEXT,
  ADD COLUMN about TEXT,
  ADD COLUMN links TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN inventory_photos TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN submitted_at TIMESTAMPTZ,
  ADD COLUMN review_note TEXT,
  -- Limits for new sellers. NULL means no limit (trusted seller).
  ADD COLUMN max_active_offers INT DEFAULT 50 CHECK (max_active_offers > 0),
  ADD COLUMN max_offer_price NUMERIC(12,2) DEFAULT 5000 CHECK (max_offer_price > 0);

UPDATE vendors SET max_active_offers = NULL, max_offer_price = NULL WHERE is_platform;

-- Until now sellers activated themselves, so nobody has been approved by a person yet.
UPDATE vendors SET status = 'pending_kyc' WHERE status = 'active' AND NOT is_platform;

CREATE TABLE vendor_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id UUID NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL CHECK (action IN ('submit', 'approve', 'reject', 'suspend', 'reinstate', 'limits')),
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_vendor_reviews_vendor ON vendor_reviews (vendor_id, created_at DESC);

-- The only offers a buyer may see or buy. Every public query reads from here.
CREATE VIEW sellable_offers AS
  SELECT o.* FROM offers o
  JOIN vendors v ON v.id = o.vendor_id
  WHERE o.is_active AND (v.is_platform OR (v.status = 'active' AND v.charges_enabled));
