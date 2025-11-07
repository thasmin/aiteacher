-- Remove short answer question type support
-- This migration removes the short_answer question type and makes multiple choice the only supported type

-- Drop old constraints
ALTER TABLE answers DROP CONSTRAINT IF EXISTS valid_answer;
ALTER TABLE questions DROP CONSTRAINT IF EXISTS valid_multiple_choice;

-- Update questions table to make multiple choice fields required
ALTER TABLE questions
  ALTER COLUMN options SET NOT NULL,
  ALTER COLUMN correct_option SET NOT NULL;

-- Update answers table to make multiple choice fields required
ALTER TABLE answers
  ALTER COLUMN selected_option SET NOT NULL,
  ALTER COLUMN is_correct SET NOT NULL;

-- Add new simpler constraint for questions
ALTER TABLE questions
  ADD CONSTRAINT valid_multiple_choice CHECK (type = 'multiple_choice');
