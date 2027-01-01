-- Decks: recognize the cards of a pasted list and keep the lists the site offers.
-- Needs 004 (cards.collector_number and tcg_sets).

-- The same card has a different name in each printing ("Nami (Alternate Art)", "Plains (293) - JP
-- Full Art", "Basic Fire Energy - 002") and deck builders write it in yet another way. This key is
-- the same for all of them. For two-sided cards it is the front side.
CREATE FUNCTION deck_card_key(name TEXT) RETURNS TEXT AS $$
  SELECT NULLIF(regexp_replace(
    regexp_replace(
      replace(replace(replace(lower(unaccent(
        regexp_replace(
          regexp_replace(split_part(name, '//', 1), '\s+[(\[].*$', ''),
          '\s+-\s+[A-Za-z]*\d+[A-Za-z]*(-\d+)?(/\S+)?\s*$', '')
      )), '&', ' and '), '♀', ' f'), '♂', ' m'),
      '[^a-z0-9]+', '', 'g'),
    '^basic(\w+energy)$', '\1'), '')
$$ LANGUAGE sql STABLE;

-- "001/298" and "1" are the same number; "OGN-030a" is "30A". One Piece numbers stay whole: "OP01-016".
CREATE FUNCTION deck_number_key(number TEXT) RETURNS TEXT AS $$
  SELECT NULLIF(regexp_replace(
    regexp_replace(upper(trim(split_part(number, '/', 1))), '^[A-Z]{2,4}-', ''),
    '^0+(?=.)', ''), '')
$$ LANGUAGE sql STABLE;

ALTER TABLE cards ADD COLUMN deck_key TEXT, ADD COLUMN deck_number TEXT;

CREATE FUNCTION cards_deck_keys_update() RETURNS trigger AS $$
BEGIN
  NEW.deck_key := deck_card_key(NEW.name);
  NEW.deck_number := deck_number_key(NEW.collector_number);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER cards_deck_keys_trigger
  BEFORE INSERT OR UPDATE ON cards
  FOR EACH ROW EXECUTE FUNCTION cards_deck_keys_update();

UPDATE cards SET deck_key = NULL; -- the trigger fills both columns

CREATE INDEX idx_cards_deck_key ON cards (tcg_category_id, deck_key);
CREATE INDEX idx_cards_deck_number ON cards (tcg_category_id, deck_number);

-- Lists that the site offers. The text is kept as pasted and read again on every visit.
CREATE TABLE decks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  game TEXT NOT NULL CHECK (game IN ('riftbound', 'pokemon', 'one-piece', 'magic')),
  name TEXT NOT NULL CHECK (name <> ''),
  description TEXT NOT NULL DEFAULT '',
  source_url TEXT,
  list TEXT NOT NULL CHECK (list <> ''),
  is_published BOOLEAN NOT NULL DEFAULT false,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_decks_published ON decks (game, created_at DESC) WHERE is_published;
