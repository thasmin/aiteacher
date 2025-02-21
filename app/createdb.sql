CREATE TABLE titles(name text, author text);
CREATE TABLE chapters(titleId integer NOT NULL, num integer NOT NULL, name text NOT NULL, foreign key(titleId) references title(rowid));
CREATE TABLE learningObjectives(chapterId integer NOT NULL, userId integer NOT NULL, name text NOT NULL, description text NOT NULL, foreign key(chapterId) references chapters(rowid));
CREATE TABLE questions(loId integer NOT NULL, userId integer NOT NULL, text text NOT NULL, num number, foreign key(loId) references learningObjectives(rowid));
CREATE TABLE answers(questionId integer NOT NULL, userId integer NOT NULL, text text NOT NULL, score integer, feedback text, nextSteps text, foreign key(questionId) references questions(rowid));
CREATE TABLE lessons(answerId integer NOT NULL, step integer NOT NULL, userId integer NOT NULL, text text NOT NULL, foreign key(answerId) references answers(rowid));
CREATE UNIQUE INDEX lessons_answerId_step_userId_unique ON lessons(answerId, step, userId);
CREATE TABLE users(name text NOT NULL, email text NOT NULL);
CREATE UNIQUE INDEX users_email_unique ON users(email);
CREATE TABLE oauth(userId integer NOT NULL, provider text NOT NULL, accessToken text NOT NULL, refreshToken text, expires number, picture text NOT NULL, foreign key(userId) references users(rowid));
CREATE TABLE sessions(userId integer NOT NULL, sessionId text NOT NULL, expires number NOT NULL, foreign key(userId) references users(rowid));
CREATE TABLE loginTokens(userId integer NOT NULL, token text NOT NULL, expires number NOT NULL, foreign key(userId) references users(rowid));
ALTER TABLE users ADD COLUMN stripeCustomerId text;
CREATE TABLE flashcards(answerId integer NOT NULL, userId integer NOT NULL, front text NOT NULL, back text NOT NULL, foreign key(answerId) references answers(rowid));

INSERT INTO titles(name, author) VALUES('Harry Potter and the Sorcerer''s Stone', 'J.K. Rowling');
INSERT INTO chapters(titleid, num, name) SELECT rowid, 1, 'The Boy Who Lived' FROM titles;
INSERT INTO learningObjectives(chapterId, userId, name, description) VALUES (1, 1, 'Understanding the Ordinary World', 'Students will analyze the normal life of the Dursleys and how it contrasts with the magical world.');
INSERT INTO learningObjectives(chapterId, userId, name, description) VALUES (1, 1, 'Character Introduction', 'Students will identify and describe the main characters introduced in this chapter, including Mr. and Mrs. Dursley, and their views on magic.');
INSERT INTO learningObjectives(chapterId, userId, name, description) VALUES (1, 1, 'Theme of Normalcy vs. Magic', 'Students will explore the theme of normalcy and the Dursleys'' fear of anything abnormal or magical.');
INSERT INTO learningObjectives(chapterId, userId, name, description) VALUES (1, 1, 'Foreshadowing', 'Students will recognize foreshadowing elements that set the stage for Harry''s significance and the mysterious events happening around Privet Drive.');
INSERT INTO learningObjectives(chapterId, userId, name, description) VALUES (1, 1, 'Setting the Tone', 'Students will evaluate how the author establishes the tone of the story and foreshadows the magical events to come through the descriptions of the Dursleys'' day.');
INSERT INTO learningObjectives(chapterId, userId, name, description) VALUES (1, 1, 'Plot Development', 'Students will discuss how the introduction of magical elements incrementally builds intrigue and prepares the reader for the fantasy elements of the story.');

INSERT INTO titles(name, author) VALUES('Principles of Economics 3e', 'OpenStax');
INSERT INTO chapters(titleid, num, name) SELECT rowid, 1, 'Welcome to Economics!' FROM titles t WHERE t.name = 'Principles of Economics 3e';
-- INSERT INTO chapters(titleid, num, name) SELECT rowid, 2, 'Choice in a World of Scarcity' FROM titles t WHERE t.name = 'Principles of Economics 3e';

ALTER TABLE users ADD COLUMN lastChapterId integer REFERENCES chapters(rowid);
ALTER TABLE sessions ADD COLUMN chapterId integer REFERENCES chapters(rowid);
