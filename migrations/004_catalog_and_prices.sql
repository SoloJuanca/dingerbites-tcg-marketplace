-- Catalog and market prices imported every day from TCGplayer, through tcgcsv.com.

-- Ids are TCGplayer's own. Only enabled games are imported and can be listed by sellers.
CREATE TABLE tcg_games (
  category_id BIGINT PRIMARY KEY,
  name TEXT NOT NULL,
  is_enabled BOOLEAN NOT NULL DEFAULT false,
  sets_version TIMESTAMPTZ
);

INSERT INTO tcg_games (category_id, name, is_enabled) VALUES
  (1, 'Magic: The Gathering', true),
  (3, 'Pokemon', true),
  (68, 'One Piece Card Game', true),
  (89, 'Riftbound: League of Legends Trading Card Game', true);

CREATE TABLE tcg_sets (
  group_id BIGINT PRIMARY KEY,
  category_id BIGINT NOT NULL REFERENCES tcg_games(category_id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  abbreviation TEXT,
  published_on DATE,
  source_modified_on TEXT,
  products_modified_on TEXT,      -- source_modified_on when its products were last imported
  products_synced_at TIMESTAMPTZ,
  prices_version TIMESTAMPTZ,     -- tcgcsv build these prices come from
  retry_at TIMESTAMPTZ,           -- claimed by a running sync, or waiting after an error
  sync_error TEXT
);
CREATE INDEX idx_tcg_sets_category ON tcg_sets (category_id);

CREATE TABLE catalog_sync (
  id BOOLEAN PRIMARY KEY DEFAULT true CHECK (id),
  version TIMESTAMPTZ,            -- latest tcgcsv build seen
  finished_at TIMESTAMPTZ
);
INSERT INTO catalog_sync DEFAULT VALUES;

ALTER TABLE cards
  ADD COLUMN collector_number TEXT,
  ADD COLUMN rarity TEXT;
-- cards.market_price_usd is the price of the main printing. Pesos are converted when read, so
-- cards.market_price_mxn is no longer used.

-- Current price of each printing ("Normal", "Holofoil", "1st Edition"...). A printing without
-- sales has no market price, but it can still be listed.
CREATE TABLE card_prices (
  card_id UUID NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  printing TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'tcgplayer',
  low_usd NUMERIC(12,2),
  mid_usd NUMERIC(12,2),
  high_usd NUMERIC(12,2),
  market_usd NUMERIC(12,2),
  source_updated_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (card_id, source, printing)
);

-- One row per day the market price changed, only for cards that have been listed here.
CREATE TABLE card_price_history (
  card_id UUID NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  printing TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'tcgplayer',
  day DATE NOT NULL,
  market_usd NUMERIC(12,2) NOT NULL,
  PRIMARY KEY (card_id, source, printing, day)
);

CREATE TABLE exchange_rates (
  base TEXT NOT NULL,
  quote TEXT NOT NULL,
  day DATE NOT NULL,
  rate NUMERIC(14,6) NOT NULL CHECK (rate > 0),
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (base, quote, day)
);

-- Offers name the exact printing: a 1st Edition and an Unlimited card are both "normal".
ALTER TABLE offers ADD COLUMN printing TEXT NOT NULL DEFAULT 'Normal';
UPDATE offers SET printing = CASE finish
  WHEN 'foil' THEN 'Foil' WHEN 'reverse_holo' THEN 'Reverse Holofoil' ELSE 'Normal' END;
ALTER TABLE offers DROP CONSTRAINT offers_card_id_vendor_id_condition_language_finish_key;
ALTER TABLE offers ADD CONSTRAINT offers_listing_key
  UNIQUE (card_id, vendor_id, condition, language, printing);

-- "o.*" is fixed when the view is created: rebuild it to include the new column.
DROP VIEW sellable_offers;
CREATE VIEW sellable_offers AS
  SELECT o.* FROM offers o
  JOIN vendors v ON v.id = o.vendor_id
  WHERE o.is_active AND (v.is_platform OR (v.status = 'active' AND v.charges_enabled));
