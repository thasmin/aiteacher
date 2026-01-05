-- Zones table: replaces chapters for ALU-based content
-- Part of the Atomic Learning Unit (ALU) model

CREATE TABLE zones (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title_id INTEGER NOT NULL REFERENCES titles(id) ON DELETE CASCADE,
  num INTEGER NOT NULL,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(title_id, num),
  UNIQUE(title_id, slug)
);

CREATE INDEX zones_title_id_idx ON zones(title_id);
