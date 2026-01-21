-- Migration: analytics_events_user_created_at_index
-- Created at: 2026-01-20T23:46:05.000Z
-- Improves performance of the findUsersNeedingSummaries query that runs every 10 minutes
-- Index order: created_at first for the WHERE clause range filter, then user_id for grouping

CREATE INDEX IF NOT EXISTS analytics_events_created_at_user_id_idx
ON analytics_events(created_at, user_id);
