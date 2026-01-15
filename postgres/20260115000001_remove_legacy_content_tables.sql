-- Migration: remove_legacy_content_tables
-- Created at: 2026-01-15T00:00:00.000Z
--
-- Remove legacy chapter/LO-based content tables now that ALU system has full feature parity.
-- This migration drops all legacy content tables and their dependencies.

-- Step 1: Drop views that depend on legacy tables
DROP VIEW IF EXISTS has_access;
DROP VIEW IF EXISTS latest_lo_evaluations;
DROP VIEW IF EXISTS chapter_review_evaluations;

-- Step 2: Update latest_titles view to ALU-only (remove legacy evaluation references)
DROP VIEW IF EXISTS latest_titles;

CREATE VIEW latest_titles AS
WITH alu_sessions_ranked AS (
  SELECT
    s.user_id,
    GREATEST(COALESCE(s.completed_at, s.started_at), s.started_at) AS activity_at,
    z.title_id,
    ROW_NUMBER() OVER (PARTITION BY s.user_id ORDER BY GREATEST(COALESCE(s.completed_at, s.started_at), s.started_at) DESC NULLS LAST) AS rn
  FROM alu_sessions s
  JOIN alus a ON a.id = s.alu_id
  JOIN zones z ON z.id = a.zone_id
  WHERE s.started_at IS NOT NULL OR s.completed_at IS NOT NULL
)
SELECT
  user_id,
  title_id,
  t.slug
FROM alu_sessions_ranked s
JOIN titles t ON t.id = s.title_id
WHERE s.rn = 1;

-- Step 3: Remove chapter_id column from flashcards table first (before dropping chapters)
ALTER TABLE flashcards DROP COLUMN IF EXISTS chapter_id;

-- Step 4: Drop legacy tables in foreign key dependency order
-- answers -> questions -> evaluations -> learning_objectives -> chapters

DROP TABLE IF EXISTS answers;
DROP TABLE IF EXISTS questions;
DROP TABLE IF EXISTS evaluations;
DROP TABLE IF EXISTS learning_objectives;
DROP TABLE IF EXISTS chapters;
