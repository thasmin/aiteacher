-- Migration: add_title_prices
-- Created at: 2026-01-22

-- Title prices table - stores fixed prices per currency for each title
-- Note: The UNIQUE constraint on (title_id, currency) automatically creates
-- a composite index, so no additional index is needed for lookups.
CREATE TABLE title_prices (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title_id integer NOT NULL REFERENCES titles(id) ON DELETE CASCADE,
  currency text NOT NULL,
  price integer NOT NULL,
  exchange_rate numeric(12, 6) NOT NULL,
  base_price integer NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(title_id, currency)
);
