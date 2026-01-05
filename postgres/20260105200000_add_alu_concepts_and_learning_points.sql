-- Add core concepts and key learning points to ALUs
-- These provide additional context for generating better learning objectives and questions

ALTER TABLE alus
ADD COLUMN IF NOT EXISTS core_concepts JSONB DEFAULT '[]'::JSONB;

ALTER TABLE alus
ADD COLUMN IF NOT EXISTS key_learning_points JSONB DEFAULT '[]'::JSONB;

COMMENT ON COLUMN alus.core_concepts IS 'Array of core concepts covered in this ALU';
COMMENT ON COLUMN alus.key_learning_points IS 'Array of key learning points students should understand';
