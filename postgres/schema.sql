CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE titles(
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL,
  author text NOT NULL,
  price INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'usd',
  stripe_product_id TEXT
);
CREATE TABLE chapters(
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title_id integer NOT NULL,
  num integer NOT NULL,
  name text NOT NULL,
  question text NOT NULL,
  FOREIGN KEY(title_id) REFERENCES titles(id)
);

CREATE TABLE users(
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL,
  email text NOT NULL,
  stripe_customer_id text,
  last_chapter_id integer REFERENCES chapters(id),
  role text DEFAULT 'student'
);
CREATE UNIQUE INDEX users_email_unique ON users(email);

CREATE TABLE chapter_assessments(
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  chapter_id integer NOT NULL REFERENCES chapters(id),
  user_id integer NOT NULL REFERENCES users(id),
  answer text,
  score integer,
  FOREIGN KEY(chapter_id) REFERENCES chapters(id)
);
CREATE TABLE learning_objectives(
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  num integer NOT NULL,
  chapter_id integer NOT NULL REFERENCES chapters(id),
  user_id integer NOT NULL REFERENCES users(id),
  name text NOT NULL,
  description text NOT NULL,
  deleted boolean NOT NULL DEFAULT false,
  initial_lesson text NOT NULL,
  FOREIGN KEY(chapter_id) REFERENCES chapters(id),
  UNIQUE(chapter_id, num)
);
CREATE TABLE evaluations(
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  lo_id integer NOT NULL REFERENCES learning_objectives(id),
  user_id integer NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  graded_at timestamptz,
  score integer,
  lesson text,
  CONSTRAINT valid_score CHECK (score >= 0 AND score <= 100)
);
CREATE TABLE questions(
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  lo_id integer NOT NULL REFERENCES learning_objectives(id),
  text text NOT NULL,
  num INTEGER,
  type text NOT NULL,
  options jsonb NULL,
  correct_option INTEGER NULL,
  CONSTRAINT valid_multiple_choice CHECK (
    (type = 'multiple_choice' AND options IS NOT NULL AND correct_option IS NOT NULL) OR
    (type = 'short_answer' AND (options IS NULL AND correct_option IS NULL))
  )
);
CREATE TABLE answers(
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  question_id integer NOT NULL REFERENCES questions(id),
  user_id integer NOT NULL REFERENCES users(id),
  answer_text text NULL,
  selected_option INTEGER NULL,
  is_correct BOOLEAN NULL,
  score integer,
  feedback text,
  CONSTRAINT valid_answer CHECK (
    (answer_text IS NOT NULL AND selected_option IS NULL AND is_correct IS NULL) OR
    (answer_text IS NULL AND selected_option IS NOT NULL AND is_correct IS NOT NULL)
  )
);

CREATE TABLE oauth(
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id),
  provider text NOT NULL,
  access_token text NOT NULL,
  refresh_token text,
  expires timestamptz,
  picture text NOT NULL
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
  user_id integer NOT NULL REFERENCES users(id),
  token text NOT NULL,
  expires timestamptz NOT NULL
);

CREATE TABLE flashcards(
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  answer_id integer NOT NULL REFERENCES answers(id),
  user_id integer NOT NULL REFERENCES users(id),
  front text NOT NULL,
  back text NOT NULL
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

CREATE TABLE IF NOT EXISTS subscriptions (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id),
  stripe_subscription_id text NOT NULL UNIQUE,
  plan_type text NOT NULL,
  status text NOT NULL,
  current_period_start timestamptz NOT NULL,
  current_period_end timestamptz NOT NULL,
  cancellation_date timestamptz,
  payment_method_id text,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT valid_status CHECK (status IN ('active', 'inactive', 'past_due', 'canceled', 'trialing', 'incomplete', 'incomplete_expired'))
);
CREATE INDEX IF NOT EXISTS idx_subscriptions_user_id ON subscriptions(user_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_stripe_subscription_id ON subscriptions(stripe_subscription_id);

CREATE TABLE IF NOT EXISTS title_purchases (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id),
  title_id integer NOT NULL REFERENCES titles(id),
  stripe_checkout_session_id text,
  stripe_payment_intent_id text,
  amount_paid integer NOT NULL,
  currency text NOT NULL DEFAULT 'usd',
  status text NOT NULL DEFAULT 'pending',
  purchased_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT valid_status CHECK (status IN ('pending', 'complete', 'failed', 'refunded')),
  UNIQUE(user_id, title_id)
);
CREATE INDEX IF NOT EXISTS idx_title_purchases_user_id ON title_purchases(user_id);
CREATE INDEX IF NOT EXISTS idx_title_purchases_title_id ON title_purchases(title_id);

CREATE VIEW has_access AS (
  SELECT u.id user_id, c.id chapter_id, u.role = 'admin' OR c.num <= 2 OR tp.id IS NOT NULL OR s.id IS NOT NULL has_access
	FROM chapters c
  CROSS JOIN users u
	LEFT JOIN title_purchases tp ON tp.title_id = c.title_id AND tp.user_id = u.id
	LEFT JOIN subscriptions s ON s.user_id = u.id
  GROUP BY u.id, c.id, has_access
);

CREATE TABLE llm_providers(
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  provider text NOT NULL,
  model text NOT NULL,
  start_at timestamptz NOT NULL,
  end_at timestamptz NOT NULL DEFAULT '2100-01-01',
  input_token_cost decimal(10, 8) NOT NULL,
  output_token_cost decimal(10, 8) NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_llm_providers_start ON llm_providers(start_at);
INSERT INTO llm_providers(provider, model, start_at, end_at, input_token_cost, output_token_cost)
  VALUES('openai', 'gpt-4.1', '2025-04-17', '2100-01-01', 2000 / 1000000, 800 / 1000000);
INSERT INTO llm_providers(provider, model, start_at, end_at, input_token_cost, output_token_cost)
  VALUES('openai', 'gpt-4.1-mini', '2025-04-17', '2100-01-01', 40 / 1000000, 160 / 1000000);
INSERT INTO llm_providers(provider, model, start_at, end_at, input_token_cost, output_token_cost)
  VALUES('openai', 'gpt-4.1-nano', '2025-04-17', '2100-01-01', 10 / 1000000, 40 / 1000000);
INSERT INTO llm_providers(provider, model, start_at, end_at, input_token_cost, output_token_cost)
  VALUES('openai', 'o3-mini', '2025-04-17', '2100-01-01', 110 / 1000000, 440 / 1000000);
INSERT INTO llm_providers(provider, model, start_at, end_at, input_token_cost, output_token_cost)
  VALUES('openai', 'o4-mini', '2025-04-17', '2100-01-01', 110 / 1000000, 440 / 1000000);

CREATE TABLE llm_apicall_log(
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  provider text NOT NULL,
  model text NOT NULL,
  start_at timestamptz NOT NULL,
  end_at timestamptz NOT NULL,
  user_id integer NOT NULL REFERENCES users(id),
  query_key jsonb NOT NULL,
  input_tokens integer,
  output_tokens integer,
  prompt text NOT NULL,
  response text NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_llm_apicall_log_user_id ON llm_apicall_log(user_id);

CREATE VIEW chapter_scores AS
SELECT lo.chapter_id, lo.user_id, ROUND(AVG(COALESCE(e.score, ca.score))) score
	FROM learning_objectives lo 
	LEFT JOIN (SELECT *, ROW_NUMBER() OVER (PARTITION BY lo_id, user_id ORDER BY graded_at DESC) row_num FROM evaluations) e ON lo.id = e.lo_id AND lo.user_id = e.user_id AND e.row_num = 1
  LEFT JOIN (SELECT *, ROW_NUMBER() OVER (PARTITION BY chapter_id, user_id ORDER BY id DESC) row_num FROM chapter_assessments) ca ON lo.chapter_id = ca.chapter_id AND lo.user_id = ca.user_id AND ca.row_num = 1
  GROUP BY lo.chapter_id, lo.user_id
;

INSERT INTO titles(name, author, price, stripe_product_id) VALUES('AWS Certified Cloud Practitioner', 'Amazon Web Services', 2999, 'prod_S6JsYFVx76aDzz');
INSERT INTO chapters(title_id, num, name, question) SELECT id, 1, 'Introduction to Cloud Computing and AWS', 'What is cloud computing and how does AWS exemplify this model in terms of service delivery and scalability?' FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
INSERT INTO chapters(title_id, num, name, question) SELECT id, 2, 'AWS Core Services: Compute', 'How do AWS compute services, such as EC2, enable scalable and flexible application deployments? Provide an example.' FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
INSERT INTO chapters(title_id, num, name, question) SELECT id, 3, 'AWS Core Services: Storage', 'Compare AWS storage options like S3 and EBS. In what scenarios would you choose one over the other?' FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
INSERT INTO chapters(title_id, num, name, question) SELECT id, 4, 'AWS Core Services: Databases', 'What are the key differences between AWS’s relational database services and its NoSQL offerings, and how do you decide which to use?' FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
INSERT INTO chapters(title_id, num, name, question) SELECT id, 5, 'AWS Core Services: Networking', 'How do AWS networking services like VPC and Route 53 facilitate secure and efficient network management?' FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
INSERT INTO chapters(title_id, num, name, question) SELECT id, 6, 'Security Fundamentals', 'Discuss some primary security practices in AWS that help protect data and maintain compliance.' FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
INSERT INTO chapters(title_id, num, name, question) SELECT id, 7, 'AWS Pricing and Support', 'How do AWS’s pricing models and support plans assist organizations in managing costs and resolving technical issues?' FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
INSERT INTO chapters(title_id, num, name, question) SELECT id, 8, 'Monitoring and Management', 'What role does AWS CloudWatch play in monitoring and managing cloud resources, and why is it important?' FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
INSERT INTO chapters(title_id, num, name, question) SELECT id, 9, 'Cloud Architecture Best Practices', 'Identify two best practices in designing scalable and resilient architectures on AWS and explain their benefits.' FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
INSERT INTO chapters(title_id, num, name, question) SELECT id, 10, 'Preparing for the AWS Cloud Practitioner Exam', 'What strategies would you recommend for effectively preparing for the AWS Certified Cloud Practitioner exam?' FROM titles WHERE name = 'AWS Certified Cloud Practitioner';