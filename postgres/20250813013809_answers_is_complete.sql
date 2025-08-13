-- Migration: answers_is_complete
-- Created at: 2025-08-13T01:38:09.578Z

ALTER TABLE answers ADD COLUMN is_complete BOOLEAN NOT NULL DEFAULT TRUE;

