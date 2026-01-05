-- Question-LO Weights junction table
-- Maps questions to learning objectives with relevance weights
-- Weights determine how much a question tests each LO

CREATE TABLE question_lo_weights (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  question_id INTEGER NOT NULL REFERENCES alu_questions(id) ON DELETE CASCADE,
  lo_id INTEGER NOT NULL REFERENCES alu_learning_objectives(id) ON DELETE CASCADE,
  weight DECIMAL(3,2) NOT NULL CHECK (weight > 0 AND weight <= 1),
  UNIQUE(question_id, lo_id)
);

CREATE INDEX question_lo_weights_question_id_idx ON question_lo_weights(question_id);
CREATE INDEX question_lo_weights_lo_id_idx ON question_lo_weights(lo_id);
