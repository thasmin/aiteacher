-- Migration: latest_evaluation_prefers_graded
-- Created at: 2025-07-05T16:45:48.172Z

BEGIN;
DROP VIEW IF EXISTS chapter_scores;
DROP VIEW IF EXISTS latest_evaluations;

CREATE VIEW latest_evaluations AS
WITH ordered AS (
  SELECT id, ROW_NUMBER() OVER (
    PARTITION BY lo_id, user_id
    ORDER BY CASE WHEN graded_at IS NULL THEN 1 ELSE 0 END, graded_at DESC
  ) row_num FROM evaluations
)
SELECT e.* FROM evaluations e JOIN ordered o ON e.id = o.id AND o.row_num = 1;

CREATE VIEW chapter_scores AS
SELECT c.id chapter_id, e.user_id, AVG(e.score) score FROM chapters c
LEFT JOIN learning_objectives o on c.id = o.chapter_id 
LEFT JOIN latest_evaluations e on o.id = e.lo_id
GROUP BY c.id, e.user_id;

COMMIT;
