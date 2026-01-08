-- Migration: add_alu_flashcards
-- Created at: 2026-01-07
-- Description: Add aluId column to flashcards table to support ALU-based flashcards

-- Make chapter_id nullable (ALU flashcards won't have a chapter)
ALTER TABLE flashcards ALTER COLUMN chapter_id DROP NOT NULL;

-- Add alu_id column
ALTER TABLE flashcards ADD COLUMN alu_id INTEGER REFERENCES alus(id);

-- Add index for alu_id queries
CREATE INDEX idx_flashcards_alu_id ON flashcards(alu_id);
CREATE INDEX idx_flashcards_alu_id_user_id ON flashcards(alu_id, user_id);

-- Add constraint to ensure either chapter_id or alu_id is set (but not both, and not neither)
ALTER TABLE flashcards ADD CONSTRAINT flashcards_chapter_or_alu_check
  CHECK (
    (chapter_id IS NOT NULL AND alu_id IS NULL) OR
    (chapter_id IS NULL AND alu_id IS NOT NULL)
  );
