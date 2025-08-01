-- Migration: change_correct_answer_to_array
-- Created at: 2025-08-01T00:54:39.221Z

-- Change correct_answer from single integer to array of integers
ALTER TABLE practice_exam_questions 
DROP CONSTRAINT practice_exam_questions_correct_answer_check;

ALTER TABLE practice_exam_questions 
ALTER COLUMN correct_answer TYPE integer[] USING ARRAY[correct_answer];

-- Add constraint to ensure all values in array are between 0 and 4
ALTER TABLE practice_exam_questions 
ADD CONSTRAINT practice_exam_questions_correct_answer_check 
CHECK (
  array_length(correct_answer, 1) >= 1 AND 
  correct_answer <@ ARRAY[0,1,2,3,4]
);
