-- Migration: update_latest_titles_for_alus
-- Created at: 2026-01-14T00:00:00.000Z
--
-- Update the latest_titles view to also consider ALU sessions
-- so that users working with ALU content get proper title tracking.

DROP VIEW IF EXISTS latest_titles;

CREATE VIEW latest_titles AS
WITH legacy_evaluations AS (
  SELECT
    user_id,
    completed_at AS activity_at,
    chapter_id AS chapter_id,
    ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY completed_at DESC NULLS LAST) AS rn
  FROM evaluations e
  WHERE lo_id IS NOT NULL AND completed_at IS NOT NULL
),
alu_sessions AS (
  SELECT
    s.user_id,
    GREATEST(COALESCE(s.completed_at, s.started_at), s.started_at) AS activity_at,
    z.title_id,
    ROW_NUMBER() OVER (PARTITION BY s.user_id ORDER BY GREATEST(COALESCE(s.completed_at, s.started_at), s.started_at) DESC NULLS LAST) AS rn
  FROM alu_sessions s
  JOIN alus a ON a.id = s.alu_id
  JOIN zones z ON z.id = a.zone_id
  WHERE s.started_at IS NOT NULL OR s.completed_at IS NOT NULL
),
legacy_titles AS (
  SELECT
    user_id,
    c.title_id,
    t.slug,
    activity_at
  FROM legacy_evaluations e
  JOIN chapters c ON c.id = e.chapter_id
  JOIN titles t ON t.id = c.title_id
  WHERE e.rn = 1
),
alu_titles AS (
  SELECT
    user_id,
    title_id,
    t.slug,
    activity_at
  FROM alu_sessions s
  JOIN titles t ON t.id = s.title_id
  WHERE s.rn = 1
),
combined AS (
  SELECT user_id, title_id, slug, activity_at FROM legacy_titles
  UNION ALL
  SELECT user_id, title_id, slug, activity_at FROM alu_titles
),
ranked AS (
  SELECT
    user_id,
    title_id,
    slug,
    ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY activity_at DESC NULLS LAST) AS rn
  FROM combined
)
SELECT user_id, title_id, slug
FROM ranked
WHERE rn = 1;
