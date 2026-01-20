-- Migration: analytics_events_user_created_at_index
-- Created at: 2026-01-20T23:46:05.000Z
-- Improves performance of the findUsersNeedingSummaries query that runs every 10 minutes

CREATE INDEX IF NOT EXISTS analytics_events_user_id_created_at_idx
ON analytics_events(user_id, created_at DESC);
