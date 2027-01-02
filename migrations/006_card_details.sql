-- What TCGplayer says about each card (HP, cost, color, rules text...), and its past prices.

-- { "TCGplayer field name": "value" }. The fields change with the game: see src/lib/cardDetails.js.
ALTER TABLE cards ADD COLUMN attributes JSONB;
-- Ask for every product again in the next sync, to fill the new column.
UPDATE tcg_sets SET products_synced_at = NULL;

-- One price a week for every printing, listed or not. card_price_history keeps the daily detail of
-- listed cards. Position 1 is 2024-02-08, the first day tcgcsv has, and each position is a week later.
-- One array per printing takes about a tenth of the space of one row per week.
CREATE TABLE card_price_weeks (
  card_id UUID NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  printing TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'tcgplayer',
  market_usd REAL[] NOT NULL,
  PRIMARY KEY (card_id, source, printing)
);

-- Weeks already complete for each game, so no archive is downloaded twice.
CREATE TABLE price_weeks (
  category_id BIGINT NOT NULL REFERENCES tcg_games(category_id) ON DELETE CASCADE,
  day DATE NOT NULL,
  PRIMARY KEY (category_id, day)
);
