-- KGS views for quiz composition queries

-- LOs with high knowledge gaps (gap recovery candidates)
CREATE VIEW high_gap_los AS
SELECT
  kgs.user_id,
  kgs.lo_id,
  alo.alu_id,
  alo.name as lo_name,
  kgs.score,
  kgs.last_answered_at,
  kgs.answer_count
FROM knowledge_gap_scores kgs
JOIN alu_learning_objectives alo ON alo.id = kgs.lo_id
WHERE kgs.score > 0.5
ORDER BY kgs.score DESC;

-- LOs mastered but not answered recently (spaced repetition candidates)
CREATE VIEW mastered_stale_los AS
SELECT
  kgs.user_id,
  kgs.lo_id,
  alo.alu_id,
  alo.name as lo_name,
  kgs.score,
  kgs.last_answered_at,
  kgs.answer_count
FROM knowledge_gap_scores kgs
JOIN alu_learning_objectives alo ON alo.id = kgs.lo_id
WHERE kgs.score < 0.3
  AND kgs.last_answered_at < NOW() - INTERVAL '7 days'
ORDER BY kgs.last_answered_at ASC;
