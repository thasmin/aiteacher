-- ALU Answers table
-- Tracks individual question answers with confidence ratings

CREATE TABLE alu_answers (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  session_id INTEGER NOT NULL REFERENCES alu_sessions(id) ON DELETE CASCADE,
  question_id INTEGER NOT NULL REFERENCES alu_questions(id) ON DELETE CASCADE,
  selected_option INTEGER NOT NULL,
  is_correct BOOLEAN NOT NULL,
  confidence INTEGER NOT NULL CHECK (confidence BETWEEN 1 AND 5),
  answered_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  feedback TEXT,
  is_complete BOOLEAN NOT NULL DEFAULT false,
  UNIQUE(session_id, question_id)
);

CREATE INDEX alu_answers_session_id_idx ON alu_answers(session_id);
CREATE INDEX alu_answers_question_id_idx ON alu_answers(question_id);
