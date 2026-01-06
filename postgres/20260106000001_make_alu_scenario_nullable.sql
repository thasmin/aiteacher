-- Make ALU scenario nullable to support shell creation
-- Shells have name + core concepts but no scenario yet

ALTER TABLE alus
ALTER COLUMN scenario DROP NOT NULL;
