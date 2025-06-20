-- Migration: add_title_ord_tags
-- Created at: 2025-06-20T01:27:13.823Z

ALTER TABLE titles ADD COLUMN tags text array NOT NULL DEFAULT '{}';
ALTER TABLE titles ADD COLUMN ord integer NOT NULL DEFAULT 0;
ALTER TABLE titles ALTER COLUMN ord DROP DEFAULT;
UPDATE titles t1 SET ord = (SELECT 1 + COUNT(1) FROM titles t2 WHERE t2.id < t1.id), tags = '{"AWS"}';
