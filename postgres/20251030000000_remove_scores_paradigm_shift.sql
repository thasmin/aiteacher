-- Migration: remove_scores_paradigm_shift
-- Created at: 2025-10-30T00:00:00.000Z
--
-- Transform from pass/fail scoring model to knowledge gap tracking model.
-- Evaluations now track completion and knowledge gaps instead of scores.
-- Chapter reviews reuse the evaluation structure with lo_id=NULL.

-- 1. Add chapter_id column to evaluations (temporarily nullable for backfill)
ALTER TABLE evaluations
ADD COLUMN chapter_id INTEGER REFERENCES chapters(id);

-- 2. Backfill chapter_id from learning_objectives for all existing evaluations
UPDATE evaluations
SET chapter_id = (
  SELECT lo.chapter_id
  FROM learning_objectives lo
  WHERE lo.id = evaluations.lo_id
)
WHERE lo_id IS NOT NULL;

-- 3. Make chapter_id NOT NULL now that it's backfilled
ALTER TABLE evaluations
ALTER COLUMN chapter_id SET NOT NULL;

-- 4. Add completed_at column to replace grading concept
ALTER TABLE evaluations
ADD COLUMN completed_at TIMESTAMPTZ;

-- 5. Migrate existing graded_at data to completed_at
UPDATE evaluations
SET completed_at = graded_at
WHERE graded_at IS NOT NULL;

-- 6. Drop old views that depend on score (must happen BEFORE dropping score column)
DROP VIEW IF EXISTS latest_evaluations CASCADE;
DROP VIEW IF EXISTS chapter_scores CASCADE;

-- 7. Drop chapter_assessments table (replaced by LO-based evaluations)
DROP TABLE IF EXISTS chapter_assessments CASCADE;

-- 8. Drop score column and its constraint
ALTER TABLE evaluations
DROP CONSTRAINT IF EXISTS valid_score;

ALTER TABLE evaluations
DROP COLUMN score;

-- 9. Make lo_id nullable to support chapter review evaluations
ALTER TABLE evaluations
ALTER COLUMN lo_id DROP NOT NULL;

-- 11. Drop graded_at column (must happen BEFORE creating new views that use SELECT *)
ALTER TABLE evaluations
DROP COLUMN graded_at;

-- 12. Drop indexes that referenced graded_at
DROP INDEX IF EXISTS evaluations_user_id_graded_at_idx;
DROP INDEX IF EXISTS chapter_assessments_user_id_idx;
DROP INDEX IF EXISTS chapter_assessments_user_id_created_at_idx;

-- 13. Recreate latest_titles view without chapter_assessments
-- This view tracks the most recent activity across evaluations
DROP VIEW IF EXISTS latest_titles;

CREATE VIEW latest_titles AS
WITH evaluations AS (
  SELECT
    user_id,
    completed_at AS eval_at,
    chapter_id AS eval_chapter_id,
    ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY completed_at DESC NULLS LAST) AS rn
  FROM evaluations e
  WHERE lo_id IS NOT NULL AND completed_at IS NOT NULL
)
SELECT
  user_id,
  c.title_id,
  t.slug
FROM evaluations e
JOIN chapters c ON c.id = e.eval_chapter_id
JOIN titles t ON t.id = c.title_id
WHERE e.rn = 1;

-- 14. Create new view: latest_lo_evaluations
-- Shows most recent completed evaluation per learning objective per user
CREATE VIEW latest_lo_evaluations AS
WITH ordered AS (
  SELECT
    id,
    ROW_NUMBER() OVER (
      PARTITION BY lo_id, user_id
      ORDER BY completed_at DESC NULLS LAST
    ) AS row_num
  FROM evaluations
  WHERE lo_id IS NOT NULL AND completed_at IS NOT NULL
)
SELECT e.*
FROM evaluations e
JOIN ordered o ON e.id = o.id
WHERE o.row_num = 1;

-- 15. Create new view: chapter_review_evaluations
-- Shows all chapter review evaluations (where lo_id IS NULL)
CREATE VIEW chapter_review_evaluations AS
SELECT *
FROM evaluations
WHERE lo_id IS NULL
ORDER BY created_at DESC;

-- 16. Create new indexes for completed_at
CREATE INDEX evaluations_user_id_completed_at_idx
ON evaluations(user_id, completed_at)
WHERE completed_at IS NOT NULL;

CREATE INDEX evaluations_chapter_id_idx
ON evaluations(chapter_id);

CREATE INDEX evaluations_lo_id_idx
ON evaluations(lo_id)
WHERE lo_id IS NOT NULL;
