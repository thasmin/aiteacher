-- Migration: add_pgvector_extension
-- Created at: 2025-07-30T23:59:35.940Z

-- Add pgvector extension for vector similarity search
CREATE EXTENSION IF NOT EXISTS vector;
