-- Migration: flashcard-justification
-- Created at: 2025-07-11T22:34:13.590Z

ALTER TABLE flashcards ADD COLUMN justification TEXT NOT NULL DEFAULT '';

