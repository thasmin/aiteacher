-- Migration: add_email_signups_table
-- Created at: 2025-08-15T13:33:44.787Z

-- Add your SQL statements here

CREATE TABLE email_signups (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  source text DEFAULT 'website',
  ip_address text,
  user_agent text
);

CREATE INDEX idx_email_signups_email ON email_signups(email);
CREATE INDEX idx_email_signups_created_at ON email_signups(created_at);
