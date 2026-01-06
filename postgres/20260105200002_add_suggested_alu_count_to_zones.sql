-- Add suggested ALU count to zones table
-- This tracks how many ALUs should be generated for each zone

ALTER TABLE zones
ADD COLUMN IF NOT EXISTS suggested_alu_count INTEGER DEFAULT 5;
