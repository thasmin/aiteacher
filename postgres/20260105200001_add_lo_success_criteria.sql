-- Add success criteria to learning objectives
-- Success criteria define what students must demonstrate to show mastery

ALTER TABLE alu_learning_objectives
ADD COLUMN IF NOT EXISTS success_criteria TEXT[];

COMMENT ON COLUMN alu_learning_objectives.success_criteria IS 'Array of specific, measurable criteria that demonstrate mastery of this learning objective';
