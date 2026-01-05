-- Add content_model column to titles table
-- Allows titles to use either legacy (chapter/LO) or ALU content model

ALTER TABLE titles ADD COLUMN content_model TEXT NOT NULL DEFAULT 'legacy' CHECK (content_model IN ('legacy', 'alu'));

CREATE INDEX titles_content_model_idx ON titles(content_model);
