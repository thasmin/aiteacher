-- Migration: has_access_not_for_pending
-- Created at: 2025-08-06T02:27:10.062Z

CREATE OR REPLACE VIEW has_access AS (
  SELECT u.id user_id, c.id chapter_id, u.role = 'admin' OR c.num <= 2 OR tp.id IS NOT NULL OR s.id IS NOT NULL has_access
	FROM chapters c
  CROSS JOIN users u
	LEFT JOIN title_purchases tp ON tp.title_id = c.title_id AND tp.user_id = u.id AND tp.status = 'complete'
	LEFT JOIN subscriptions s ON s.user_id = u.id
  GROUP BY u.id, c.id, has_access
);


