-- Partners: people of the community with a public page. Only an admin can invite them.
-- Needs 005 (decks).

CREATE TABLE partners (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  slug TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL CHECK (display_name <> ''),
  bio TEXT NOT NULL DEFAULT '',
  avatar_url TEXT,
  cover_url TEXT,
  games TEXT[] NOT NULL DEFAULT '{}',
  -- { "instagram": "https://...", ... } with the keys of src/lib/partners/socialLinks.js
  links JSONB NOT NULL DEFAULT '{}',
  -- An admin turns it off: the page and everything in it stop being public.
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Only the SHA-256 of the link's token is stored.
CREATE TABLE partner_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL CHECK (email = lower(email)),
  display_name TEXT NOT NULL CHECK (display_name <> ''),
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  invited_by UUID REFERENCES users(id) ON DELETE SET NULL,
  accepted_by UUID REFERENCES users(id) ON DELETE SET NULL,
  accepted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- One open invitation per email: inviting again replaces the link.
CREATE UNIQUE INDEX idx_partner_invitations_open ON partner_invitations (email) WHERE accepted_at IS NULL;

CREATE TABLE partner_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id UUID NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('blog', 'video')),
  title TEXT NOT NULL CHECK (title <> ''),
  body TEXT NOT NULL DEFAULT '',
  cover_url TEXT,
  video_url TEXT,
  game TEXT CHECK (game IN ('riftbound', 'pokemon', 'one-piece', 'magic')),
  is_published BOOLEAN NOT NULL DEFAULT false,
  published_at TIMESTAMPTZ,
  -- Set by an admin. The partner cannot undo it.
  hidden_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (partner_id, slug),
  CHECK (kind <> 'video' OR video_url IS NOT NULL)
);
CREATE INDEX idx_partner_posts_published ON partner_posts (published_at DESC) WHERE is_published AND hidden_at IS NULL;

-- The lists of a partner are decks like the ones of the site, with an owner.
ALTER TABLE decks
  ADD COLUMN partner_id UUID REFERENCES partners(id) ON DELETE CASCADE,
  ADD COLUMN hidden_at TIMESTAMPTZ;
CREATE INDEX idx_decks_partner ON decks (partner_id) WHERE partner_id IS NOT NULL;
