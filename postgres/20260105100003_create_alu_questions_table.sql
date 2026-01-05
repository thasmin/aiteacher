-- ALU Questions table
-- Each ALU has exactly 5 questions about its scenario

CREATE TABLE alu_questions (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  alu_id INTEGER NOT NULL REFERENCES alus(id) ON DELETE CASCADE,
  num INTEGER NOT NULL CHECK (num BETWEEN 1 AND 5),
  text TEXT NOT NULL,
  options JSONB NOT NULL,
  correct_option INTEGER NOT NULL,
  UNIQUE(alu_id, num)
);

CREATE INDEX alu_questions_alu_id_idx ON alu_questions(alu_id);
