CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE titles(id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY, name text, author text);
CREATE TABLE chapters(
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title_id integer NOT NULL,
  num integer NOT NULL,
  name text NOT NULL,
  FOREIGN KEY(title_id) REFERENCES titles(id)
);
CREATE TABLE learning_objectives(
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  chapter_id integer NOT NULL,
  name text NOT NULL,
  description text NOT NULL,
  FOREIGN KEY(chapter_id) REFERENCES chapters(id)
);
CREATE TABLE evaluations(
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  lo_id integer NOT NULL,
  user_id integer NOT NULL,
  score integer,
  next_steps jsonb NOT NULL DEFAULT '[]',
  FOREIGN KEY(lo_id) REFERENCES learning_objectives(id),
  CONSTRAINT valid_score CHECK (score >= 0 AND score <= 100),
);
CREATE TABLE questions(
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  lo_id integer NOT NULL,
  user_id integer NOT NULL,
  text text NOT NULL,
  num INTEGER,
  type text NOT NULL,
  options jsonb NULL,
  correct_option INTEGER NULL,
  FOREIGN KEY(lo_id) REFERENCES learning_objectives(id),
  CONSTRAINT valid_multiple_choice CHECK (
    (type = 'multiple_choice' AND options IS NOT NULL AND correct_option IS NOT NULL) OR
    (type = 'short_answer' AND (options IS NULL AND correct_option IS NULL))
  )
);
CREATE TABLE answers(
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  question_id integer NOT NULL,
  user_id integer NOT NULL,
  answer_text text NULL,
  selected_option INTEGER NULL,
  is_correct BOOLEAN NULL,
  score integer,
  feedback text,
  FOREIGN KEY(question_id) REFERENCES questions(id),
  CONSTRAINT valid_answer CHECK (
    (answer_text IS NOT NULL AND selected_option IS NULL AND is_correct IS NULL) OR
    (answer_text IS NULL AND selected_option IS NOT NULL AND is_correct IS NOT NULL)
  )
);
CREATE TABLE lessons(
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  answer_id integer NOT NULL,
  step integer NOT NULL,
  user_id integer NOT NULL,
  text text NOT NULL,
  FOREIGN KEY(answer_id) REFERENCES answers(id)
);
CREATE INDEX idx_lessons_answer_id ON lessons(answer_id);
CREATE UNIQUE INDEX idx_lessons_answer_id_step_user_id ON lessons(answer_id, step, user_id);

CREATE TABLE users(
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL,
  email text NOT NULL,
  stripe_customer_id text,
  last_chapter_id integer REFERENCES chapters(id),
  role text DEFAULT 'user'
);
CREATE UNIQUE INDEX users_email_unique ON users(email);
CREATE TABLE oauth(
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id integer NOT NULL,
  provider text NOT NULL,
  access_token text NOT NULL,
  refresh_token text,
  expires timestamptz,
  picture text NOT NULL,
  FOREIGN KEY(user_id) REFERENCES users(id)
);
CREATE TABLE sessions(
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id),
  session_id text NOT NULL,
  expires timestamptz NOT NULL,
  chapter_id integer REFERENCES chapters(id)
);
CREATE TABLE login_tokens(
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id integer NOT NULL,
  token text NOT NULL,
  expires timestamptz NOT NULL,
  FOREIGN KEY(user_id) REFERENCES users(id)
);

CREATE TABLE flashcards(
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  answer_id integer NOT NULL,
  user_id integer NOT NULL,
  front text NOT NULL,
  back text NOT NULL,
  FOREIGN KEY(answer_id) REFERENCES answers(id)
);

CREATE TABLE IF NOT EXISTS resources (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  external_url text,
  markdown_content text,
  content_embedding vector(1536),
  title_id integer REFERENCES titles(id),
  chapter_id integer REFERENCES chapters(id),
  created_at timestamptz DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT resource_association CHECK (
    title_id IS NOT NULL OR chapter_id IS NOT NULL
  ),
  CONSTRAINT valid_chapter_title FOREIGN KEY (chapter_id) 
    REFERENCES chapters(id) MATCH SIMPLE 
    ON UPDATE NO ACTION ON DELETE NO ACTION
);
CREATE INDEX IF NOT EXISTS idx_resources_content_embedding ON resources USING ivfflat (content_embedding vector_cosine_ops) WITH (lists = 100);

CREATE TABLE IF NOT EXISTS resource_sections (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  resource_id integer NOT NULL REFERENCES resources(id) ON DELETE CASCADE,
  title text NOT NULL,
  content text NOT NULL,
  section_order integer NOT NULL,
  section_embedding vector(1536),
  created_at timestamptz DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_resource_sections_resource_id ON resource_sections(resource_id);
CREATE INDEX IF NOT EXISTS idx_resource_sections_embedding ON resource_sections USING ivfflat (section_embedding vector_cosine_ops) WITH (lists = 100);

CREATE TABLE IF NOT EXISTS files (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  resource_id integer REFERENCES resources(id) ON DELETE CASCADE,
  filename varchar(255) NOT NULL,
  original_name varchar(255) NOT NULL,
  content_type varchar(100),
  size integer,
  url text NOT NULL,
  created_at timestamptz DEFAULT CURRENT_TIMESTAMP
);

-- INSERT INTO titles(name, author) VALUES('Harry Potter and the Sorcerer''s Stone', 'J.K. Rowling');
-- INSERT INTO chapters(title_id, num, name) SELECT id, 1, 'The Boy Who Lived' FROM titles; INSERT INTO learning_objectives( chapter_id, user_id, name, description) VALUES (1, 1, 'Understanding the Ordinary World', 'Students will analyze the normal life of the Dursleys and how it contrasts with the magical world.');
-- INSERT INTO learning_objectives(chapter_id, user_id, name, description) VALUES (1, 1, 'Character Introduction', 'Students will identify and describe the main characters introduced in this chapter, including Mr. and Mrs. Dursley, and their views on magic.');
-- INSERT INTO learning_objectives(chapter_id, user_id, name, description) VALUES (1, 1, 'Theme of Normalcy vs. Magic', 'Students will explore the theme of normalcy and the Dursleys'' fear of anything abnormal or magical.');
-- INSERT INTO learning_objectives(chapter_id, user_id, name, description) VALUES (1, 1, 'Foreshadowing', 'Students will recognize foreshadowing elements that set the stage for Harry''s significance and the mysterious events happening around Privet Drive.');
-- INSERT INTO learning_objectives(chapter_id, user_id, name, description) VALUES (1, 1, 'Setting the Tone', 'Students will evaluate how the author establishes the tone of the story and foreshadows the magical events to come through the descriptions of the Dursleys'' day.');
-- INSERT INTO learning_objectives(chapter_id, user_id, name, description) VALUES (1, 1, 'Plot Development', 'Students will discuss how the introduction of magical elements incrementally builds intrigue and prepares the reader for the fantasy elements of the story.');

-- INSERT INTO titles( name, author) VALUES('Principles of Economics 3e', 'OpenStax');
-- INSERT INTO chapters(title_id, num, name) SELECT id, 1, 'Welcome to Economics!' FROM titles t WHERE t.name = 'Principles of Economics 3e';
-- INSERT INTO chapters(title_id, num, name) SELECT id, 2, 'Choice in a World of Scarcity' FROM titles t WHERE t.name = 'Principles of Economics 3e';

INSERT INTO titles(name, author) VALUES('AWS Certified Cloud Practitioner', 'Amazon Web Services');
INSERT INTO chapters(title_id, num, name) SELECT id, 1, 'Task Statement 1.1: Define the benefits of the AWS Cloud' FROM titles t WHERE t.name = 'AWS Certified Cloud Practitioner';
INSERT INTO chapters(title_id, num, name) SELECT id, 1, 'Task Statement 1.2: Identify design principles of the AWS Cloud' FROM titles t WHERE t.name = 'AWS Certified Cloud Practitioner';
INSERT INTO chapters(title_id, num, name) SELECT id, 1, 'Task Statement 1.3: Understand the benefits of and strategies for migration to the AWS Cloud' FROM titles t WHERE t.name = 'AWS Certified Cloud Practitioner';
INSERT INTO chapters(title_id, num, name) SELECT id, 1, 'Task Statement 1.4: Understand concepts of cloud economics' FROM titles t WHERE t.name = 'AWS Certified Cloud Practitioner';
INSERT INTO chapters(title_id, num, name) SELECT id, 1, 'Task Statement 2.1: Understand the AWS shared responsibility model' FROM titles t WHERE t.name = 'AWS Certified Cloud Practitioner';
INSERT INTO chapters(title_id, num, name) SELECT id, 1, 'Task Statement 2.2: Understand AWS Cloud security, governance, and compliance concepts' FROM titles t WHERE t.name = 'AWS Certified Cloud Practitioner';
INSERT INTO chapters(title_id, num, name) SELECT id, 1, 'Task Statement 2.3: Identify AWS access management capabilities' FROM titles t WHERE t.name = 'AWS Certified Cloud Practitioner';
INSERT INTO chapters(title_id, num, name) SELECT id, 1, 'Task Statement 2.4: Identify components and resources for security' FROM titles t WHERE t.name = 'AWS Certified Cloud Practitioner';
INSERT INTO chapters(title_id, num, name) SELECT id, 1, 'Task Statement 3.1: Define methods of deploying and operating in the AWS Cloud' FROM titles t WHERE t.name = 'AWS Certified Cloud Practitioner';
INSERT INTO chapters(title_id, num, name) SELECT id, 1, 'Task Statement 3.2: Define the AWS global infrastructure' FROM titles t WHERE t.name = 'AWS Certified Cloud Practitioner';
INSERT INTO chapters(title_id, num, name) SELECT id, 1, 'Task Statement 3.3: Identify AWS compute services' FROM titles t WHERE t.name = 'AWS Certified Cloud Practitioner';
INSERT INTO chapters(title_id, num, name) SELECT id, 1, 'Task Statement 3.4: Identify AWS database services' FROM titles t WHERE t.name = 'AWS Certified Cloud Practitioner';
INSERT INTO chapters(title_id, num, name) SELECT id, 1, 'Task Statement 3.5: Identify AWS network services' FROM titles t WHERE t.name = 'AWS Certified Cloud Practitioner';
INSERT INTO chapters(title_id, num, name) SELECT id, 1, 'Task Statement 3.6: Identify AWS storage services' FROM titles t WHERE t.name = 'AWS Certified Cloud Practitioner';
INSERT INTO chapters(title_id, num, name) SELECT id, 1, 'Task Statement 3.7: Identify AWS artificial intelligence and machine learning (AI/ML) services and analytics services' FROM titles t WHERE t.name = 'AWS Certified Cloud Practitioner';
INSERT INTO chapters(title_id, num, name) SELECT id, 1, 'Task Statement 3.8: Identify services from other in-scope AWS service categories' FROM titles t WHERE t.name = 'AWS Certified Cloud Practitioner';
INSERT INTO chapters(title_id, num, name) SELECT id, 1, 'Task Statement 4.1: Compare AWS pricing models' FROM titles t WHERE t.name = 'AWS Certified Cloud Practitioner';
INSERT INTO chapters(title_id, num, name) SELECT id, 1, 'Task Statement 4.2: Understand resources for billing, budget, and cost management' FROM titles t WHERE t.name = 'AWS Certified Cloud Practitioner';
INSERT INTO chapters(title_id, num, name) SELECT id, 1, 'Task Statement 4.3: Identify AWS technical resources and AWS Support options' FROM titles t WHERE t.name = 'AWS Certified Cloud Practitioner';
