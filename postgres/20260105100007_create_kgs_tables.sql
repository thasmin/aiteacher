-- Knowledge Gap Score (KGS) tables
-- Tracks running KGS per LO per user and maintains audit trail

-- Running KGS per learning objective per user
CREATE TABLE knowledge_gap_scores (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lo_id INTEGER NOT NULL REFERENCES alu_learning_objectives(id) ON DELETE CASCADE,
  score DECIMAL(5,4) NOT NULL CHECK (score >= 0 AND score <= 1),
  last_answered_at TIMESTAMPTZ NOT NULL,
  answer_count INTEGER NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id, lo_id)
);

CREATE INDEX kgs_user_id_idx ON knowledge_gap_scores(user_id);
CREATE INDEX kgs_lo_id_idx ON knowledge_gap_scores(lo_id);
CREATE INDEX kgs_score_idx ON knowledge_gap_scores(score DESC);
CREATE INDEX kgs_last_answered_idx ON knowledge_gap_scores(last_answered_at);
CREATE INDEX kgs_high_gap_idx ON knowledge_gap_scores(user_id, score) WHERE score > 0.5;
CREATE INDEX kgs_mastered_idx ON knowledge_gap_scores(user_id, score, last_answered_at) WHERE score < 0.3;

-- Full audit trail for KGS calculations
CREATE TABLE kgs_audit_log (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lo_id INTEGER NOT NULL REFERENCES alu_learning_objectives(id) ON DELETE CASCADE,
  answer_id INTEGER NOT NULL REFERENCES alu_answers(id) ON DELETE CASCADE,
  question_weight DECIMAL(3,2) NOT NULL,
  is_correct BOOLEAN NOT NULL,
  confidence INTEGER NOT NULL,
  lesson_viewed BOOLEAN NOT NULL,
  raw_score DECIMAL(5,4) NOT NULL,
  weighted_score DECIMAL(5,4) NOT NULL,
  previous_kgs DECIMAL(5,4),
  new_kgs DECIMAL(5,4) NOT NULL,
  calculation_details JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX kgs_audit_user_id_idx ON kgs_audit_log(user_id);
CREATE INDEX kgs_audit_lo_id_idx ON kgs_audit_log(lo_id);
CREATE INDEX kgs_audit_answer_id_idx ON kgs_audit_log(answer_id);
CREATE INDEX kgs_audit_created_idx ON kgs_audit_log(created_at DESC);
