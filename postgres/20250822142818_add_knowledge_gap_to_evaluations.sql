-- Migration: add_knowledge_gap_to_evaluations
-- Created at: 2025-08-22T14:28:18.585Z

-- Add knowledge_gap field to evaluations table to store LLM-generated knowledge gap assessments
ALTER TABLE evaluations ADD COLUMN knowledge_gap TEXT;

CREATE OR REPLACE VIEW latest_evaluations AS
WITH ordered AS (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY lo_id, user_id ORDER BY graded_at DESC) row_num FROM evaluations
  WHERE graded_at IS NOT NULL
)
SELECT e.* FROM evaluations e JOIN ordered o ON e.id = o.id AND o.row_num = 1
;