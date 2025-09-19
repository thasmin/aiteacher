-- Migration: chapter-assessment-knowledge-gap
-- Created at: 2025-09-18T13:33:03.866Z

ALTER TABLE chapter_assessments
ADD COLUMN knowledge_gap TEXT NULL;

