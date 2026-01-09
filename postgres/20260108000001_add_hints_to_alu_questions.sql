-- Migration: add_hints_to_alu_questions
-- Created at: 2026-01-08
-- Description: Add hint column to alu_questions and hint_used to alu_answers
-- This supports the Partial Knowledge / Scaffolded Success learning feature

-- Add hint column to questions
-- Each question has a hint that can help students who are struggling
ALTER TABLE alu_questions
ADD COLUMN hint TEXT;

COMMENT ON COLUMN alu_questions.hint IS 'A hint to help students who are struggling with the question. Should guide without giving away the answer.';

-- Add hint_used column to answers
-- Tracks whether the student used the hint before answering
ALTER TABLE alu_answers
ADD COLUMN hint_used BOOLEAN NOT NULL DEFAULT false;

COMMENT ON COLUMN alu_answers.hint_used IS 'Whether the student viewed the hint before submitting their answer. Used to identify fragile knowledge.';

-- Add hint_used to KGS audit log for complete calculation tracking
ALTER TABLE kgs_audit_log
ADD COLUMN hint_used BOOLEAN NOT NULL DEFAULT false;

COMMENT ON COLUMN kgs_audit_log.hint_used IS 'Whether the hint was used, affects KGS calculation (fragile knowledge).';
