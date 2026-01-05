-- ALU Learning Objectives table
-- Each ALU has 3-4 learning objectives that questions map to

CREATE TABLE alu_learning_objectives (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  alu_id INTEGER NOT NULL REFERENCES alus(id) ON DELETE CASCADE,
  num INTEGER NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  UNIQUE(alu_id, num)
);

CREATE INDEX alu_lo_alu_id_idx ON alu_learning_objectives(alu_id);
