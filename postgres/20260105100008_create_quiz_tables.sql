-- Quiz tables for composite quiz tracking
-- Quizzes contain 5 ALU questions + 2 gap recovery + 2 spaced repetition

CREATE TABLE quiz_sessions (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  alu_session_id INTEGER NOT NULL REFERENCES alu_sessions(id) ON DELETE CASCADE,
  started_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TIMESTAMPTZ
);

CREATE INDEX quiz_sessions_user_id_idx ON quiz_sessions(user_id);
CREATE INDEX quiz_sessions_alu_session_id_idx ON quiz_sessions(alu_session_id);

CREATE TABLE quiz_questions (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  quiz_session_id INTEGER NOT NULL REFERENCES quiz_sessions(id) ON DELETE CASCADE,
  question_id INTEGER NOT NULL REFERENCES alu_questions(id) ON DELETE CASCADE,
  question_type TEXT NOT NULL CHECK (question_type IN ('alu', 'gap_recovery', 'spaced_repetition')),
  source_alu_id INTEGER NOT NULL REFERENCES alus(id) ON DELETE CASCADE,
  num INTEGER NOT NULL,
  UNIQUE(quiz_session_id, num)
);

CREATE INDEX quiz_questions_session_idx ON quiz_questions(quiz_session_id);
CREATE INDEX quiz_questions_question_id_idx ON quiz_questions(question_id);
