-- Migration: add_practice_exam_questions_table
-- Created at: 2025-07-30T23:59:49.246Z

-- Create practice_exam_questions table for multiple choice questions with vector embeddings
CREATE TABLE practice_exam_questions (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title_id integer NOT NULL REFERENCES titles(id),
  question_text text NOT NULL,
  answer_a text NOT NULL,
  answer_b text NOT NULL,
  answer_c text NOT NULL,
  answer_d text NOT NULL,
  answer_e text NOT NULL,
  correct_answer integer NOT NULL CHECK (correct_answer >= 1 AND correct_answer <= 5),
  embedding vector(1536),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Create indexes for efficient querying
CREATE INDEX idx_practice_exam_questions_title_id ON practice_exam_questions(title_id);
CREATE INDEX idx_practice_exam_questions_embedding ON practice_exam_questions USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);
