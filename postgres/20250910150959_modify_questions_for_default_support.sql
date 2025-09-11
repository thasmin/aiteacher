-- Migration: modify_questions_for_default_support
-- Created at: 2025-09-10T15:09:59.046Z

-- Modify questions table to support default questions linked to learning objectives
-- This allows questions to be associated either with evaluations or directly with learning objectives

-- Add lo_id column to questions table
ALTER TABLE questions
ADD COLUMN lo_id integer REFERENCES learning_objectives(id);

-- Make eval_id nullable since questions can now be linked to LOs directly
ALTER TABLE questions
ALTER COLUMN eval_id DROP NOT NULL;

-- Add constraint to ensure either eval_id or lo_id is set, but not both
ALTER TABLE questions
ADD CONSTRAINT questions_eval_or_lo_check 
CHECK ((eval_id IS NOT NULL AND lo_id IS NULL) OR (eval_id IS NULL AND lo_id IS NOT NULL));

