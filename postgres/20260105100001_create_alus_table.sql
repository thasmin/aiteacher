-- ALUs (Atomic Learning Units) table
-- Each ALU contains a scenario with 5 questions and 3-4 learning objectives

CREATE TABLE alus (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  zone_id INTEGER NOT NULL REFERENCES zones(id) ON DELETE CASCADE,
  num INTEGER NOT NULL,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  scenario TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(zone_id, num),
  UNIQUE(zone_id, slug)
);

CREATE INDEX alus_zone_id_idx ON alus(zone_id);
