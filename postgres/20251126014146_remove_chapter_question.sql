-- Migration: remove_chapter_question
-- Created at: 2025-11-26T01:41:46.089Z

ALTER TABLE chapters DROP COLUMN question;

