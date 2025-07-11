-- Migration: modify_flashcards_table
-- Created at: 2025-07-09T22:26:01.790Z

DROP TABLE IF EXISTS flashcards;
CREATE TABLE flashcards (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  chapter_id integer NOT NULL REFERENCES chapters(id),
  user_id text REFERENCES users(id),
  front text NOT NULL,
  back text NOT NULL
);
CREATE INDEX idx_flashcards_chapter_id ON flashcards(chapter_id);
CREATE INDEX idx_flashcards_chapter_id_user_id ON flashcards(chapter_id, user_id);
