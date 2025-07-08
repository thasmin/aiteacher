-- Migration: chapters-titleid-index
-- Created at: 2025-07-08T23:23:02.748Z

CREATE INDEX IF NOT EXISTS chapters_title_id_idx ON chapters(title_id);

