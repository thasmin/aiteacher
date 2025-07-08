-- Migration: add_goals
-- Created at: 2025-07-07T22:17:43.827Z

CREATE TABLE IF NOT EXISTS goals (
  id SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL,
  title_id INTEGER NOT NULL,
  target_date DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, title_id)
);
CREATE INDEX IF NOT EXISTS goals_user_id_title_id_idx ON goals(user_id, title_id);
