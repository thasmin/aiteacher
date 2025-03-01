-- create database with psql
CREATE DATABASE aiteacher;
CREATE USER aiteacher WITH ENCRYPTED PASSWORD 'aiteacher';
GRANT ALL PRIVILEGES ON DATABASE aiteacher TO aiteacher;
\c aiteacher
GRANT USAGE, CREATE ON SCHEMA public TO aiteacher;
ALTER SCHEMA public OWNER TO aiteacher;

-- create schema
DROP SCHEMA IF EXISTS public CASCADE;
CREATE SCHEMA public;
CREATE TABLE titles(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, name text, author text);
CREATE TABLE chapters(
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  titleId bigint NOT NULL,
  num integer NOT NULL,
  name text NOT NULL,
  FOREIGN KEY(titleId) REFERENCES titles(id)
);
CREATE TABLE learningObjectives(
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  chapterId bigint NOT NULL,
  userId bigint NOT NULL,
  name text NOT NULL,
  description text NOT NULL,
  FOREIGN KEY(chapterId) REFERENCES chapters(id));
CREATE TABLE questions(
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  loId bigint NOT NULL,
  userId bigint NOT NULL,
  text text NOT NULL,
  num INTEGER,
  FOREIGN KEY(loId) REFERENCES learningObjectives(id));
CREATE TABLE answers(
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  questionId bigint NOT NULL,
  userId bigint NOT NULL,
  text text NOT NULL,
  score integer,
  feedback text,
  nextSteps text[],
  FOREIGN KEY(questionId) REFERENCES questions(id));
CREATE TABLE lessons(
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  answerId bigint NOT NULL,
  step integer NOT NULL,
  userId bigint NOT NULL,
  text text NOT NULL,
  FOREIGN KEY(answerId) REFERENCES answers(id));
CREATE UNIQUE INDEX lessons_answerId_step_userId_unique ON lessons(answerId, step, userId);
CREATE TABLE users(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, name text NOT NULL, email text NOT NULL);
CREATE UNIQUE INDEX users_email_unique ON users(email);
CREATE TABLE oauth(
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  userId bigint NOT NULL,
  provider text NOT NULL,
  accessToken text NOT NULL,
  refreshToken text,
  expires INTEGER,
  picture text NOT NULL,
  FOREIGN KEY(userId) REFERENCES users(id));
CREATE TABLE sessions(
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  userId bigint NOT NULL,
  sessionId text NOT NULL,
  expires timestamptz NOT NULL,
  FOREIGN KEY(userId) REFERENCES users(id));
CREATE TABLE loginTokens(
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  userId bigint NOT NULL,
  token text NOT NULL,
  expires timestamptz NOT NULL,
  FOREIGN KEY(userId) REFERENCES users(id));
ALTER TABLE users ADD COLUMN stripeCustomerId text;
CREATE TABLE flashcards(
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  answerId bigint NOT NULL,
  userId bigint NOT NULL,
  front text NOT NULL,
  back text NOT NULL,
  FOREIGN KEY(answerId) REFERENCES answers(id));

INSERT INTO titles(name, author) VALUES('Harry Potter and the Sorcerer''s Stone', 'J.K. Rowling');
INSERT INTO chapters(titleid, num, name) SELECT id, 1, 'The Boy Who Lived' FROM titles; INSERT INTO learningObjectives( chapterId, userId, name, description) VALUES (1, 1, 'Understanding the Ordinary World', 'Students will analyze the normal life of the Dursleys and how it contrasts with the magical world.');
INSERT INTO learningObjectives(chapterId, userId, name, description) VALUES (1, 1, 'Character Introduction', 'Students will identify and describe the main characters introduced in this chapter, including Mr. and Mrs. Dursley, and their views on magic.');
INSERT INTO learningObjectives(chapterId, userId, name, description) VALUES (1, 1, 'Theme of Normalcy vs. Magic', 'Students will explore the theme of normalcy and the Dursleys'' fear of anything abnormal or magical.');
INSERT INTO learningObjectives(chapterId, userId, name, description) VALUES (1, 1, 'Foreshadowing', 'Students will recognize foreshadowing elements that set the stage for Harry''s significance and the mysterious events happening around Privet Drive.');
INSERT INTO learningObjectives(chapterId, userId, name, description) VALUES (1, 1, 'Setting the Tone', 'Students will evaluate how the author establishes the tone of the story and foreshadows the magical events to come through the descriptions of the Dursleys'' day.');
INSERT INTO learningObjectives(chapterId, userId, name, description) VALUES (1, 1, 'Plot Development', 'Students will discuss how the introduction of magical elements incrementally builds intrigue and prepares the reader for the fantasy elements of the story.');

INSERT INTO titles( name, author) VALUES('Principles of Economics 3e', 'OpenStax');
INSERT INTO chapters(titleid, num, name) SELECT id, 1, 'Welcome to Economics!' FROM titles t WHERE t.name = 'Principles of Economics 3e';
INSERT INTO chapters(titleid, num, name) SELECT id, 2, 'Choice in a World of Scarcity' FROM titles t WHERE t.name = 'Principles of Economics 3e';

ALTER TABLE users ADD COLUMN lastChapterId bigint REFERENCES chapters(id);
ALTER TABLE sessions ADD COLUMN chapterId bigint REFERENCES chapters(id);