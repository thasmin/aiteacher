-- Migration: add_chapter_0
-- Created at: 2025-12-26
-- Adds Chapter 0 "Getting Started" onboarding chapter for AWS Certified Cloud Practitioner

-- Insert Chapter 0 (num=0 so it appears before Chapter 1)
INSERT INTO chapters(title_id, num, name, slug, description)
SELECT id, 0, 'Getting Started', 'getting-started',
  'Learn how Knowledge Gap Guide works with a hands-on cloud computing example.'
FROM titles WHERE slug = 'aws-certified-cloud-practitioner';

-- Insert Learning Objective for Chapter 0
-- default_lesson will be populated via admin endpoint using LLM
INSERT INTO learning_objectives(chapter_id, slug, num, name, description, default_lesson)
SELECT c.id, 'how-it-works', 1,
  'How Knowledge Gap Guide Works',
  'Understand how AI-powered learning identifies and addresses your knowledge gaps.',
  ''
FROM chapters c
JOIN titles t ON c.title_id = t.id
WHERE t.slug = 'aws-certified-cloud-practitioner' AND c.num = 0;
