-- Migration: add_user_event_summaries
-- Created at: 2026-01-20

-- User event summaries table - stores AI-generated summaries of user activity
CREATE TABLE user_event_summaries (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  summary text NOT NULL,
  funnel_stage text NOT NULL,
  engagement_level text NOT NULL,
  last_event_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id)
);

-- Index for efficient lookups
CREATE INDEX idx_user_event_summaries_user_id ON user_event_summaries(user_id);
