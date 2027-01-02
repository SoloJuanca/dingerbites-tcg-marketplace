-- Where each deck was played. Everything is optional: a casual list has no tournament.
ALTER TABLE decks
  ADD COLUMN format TEXT NOT NULL DEFAULT '',
  ADD COLUMN player_name TEXT NOT NULL DEFAULT '',
  ADD COLUMN event_name TEXT NOT NULL DEFAULT '',
  ADD COLUMN event_place TEXT NOT NULL DEFAULT '',
  ADD COLUMN event_on DATE,               -- the day the deck was used
  ADD COLUMN event_players INT CHECK (event_players > 0),
  ADD COLUMN event_placing INT CHECK (event_placing > 0);
