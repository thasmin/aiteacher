-- Migration to add pg-boss schema
-- This creates the necessary tables for the pg-boss job queue system

-- pg-boss will create its own schema and tables when initialized,
-- but we can create them explicitly to have better control over the process

-- Create schema if it doesn't exist
CREATE SCHEMA IF NOT EXISTS pgboss;

-- Let pg-boss handle the table creation during initialization
-- This is just a placeholder migration to track that pg-boss has been added
-- The actual tables will be created when the application starts and initializes pg-boss

COMMENT ON SCHEMA pgboss IS 'Schema for pg-boss job queue system';