-- ALU Sessions table
-- Tracks student progress through ALUs

CREATE TABLE alu_sessions (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  alu_id INTEGER NOT NULL REFERENCES alus(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lesson_viewed_at TIMESTAMPTZ,
  started_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TIMESTAMPTZ,
  UNIQUE(alu_id, user_id)
);

CREATE INDEX alu_sessions_user_id_idx ON alu_sessions(user_id);
CREATE INDEX alu_sessions_alu_id_idx ON alu_sessions(alu_id);
CREATE INDEX alu_sessions_completed_idx ON alu_sessions(user_id, completed_at) WHERE completed_at IS NOT NULL;
