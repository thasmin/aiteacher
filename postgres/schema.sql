-- from better-auth generate
create table "users" ("id" text not null primary key, "name" text not null, "email" text not null unique, "emailVerified" boolean not null, "image" text, "createdAt" timestamp not null, "updatedAt" timestamp not null, "stripe_customer_id" text not null default '', "role" text not null default 'student', last_title_id INTEGER, "isAnonymous" boolean);
create table "sessions" ("id" text not null primary key, "expiresAt" timestamp not null, "token" text not null unique, "createdAt" timestamp not null, "updatedAt" timestamp not null, "ipAddress" text, "userAgent" text, title_id INTEGER, "userId" text not null references "users" ("id"));
create table "account" ("id" text not null primary key, "accountId" text not null, "providerId" text not null, "userId" text not null references "users" ("id"), "accessToken" text, "refreshToken" text, "idToken" text, "accessTokenExpiresAt" timestamp, "refreshTokenExpiresAt" timestamp, "scope" text, "password" text, "createdAt" timestamp not null, "updatedAt" timestamp not null);
create table "verification" ("id" text not null primary key, "identifier" text not null, "value" text not null, "expiresAt" timestamp not null, "createdAt" timestamp, "updatedAt" timestamp);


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
  description text NOT NULL DEFAULT '',
  question text NOT NULL,
  FOREIGN KEY(title_id) REFERENCES titles(id)
);

CREATE TABLE chapter_assessments(
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  chapter_id integer NOT NULL REFERENCES chapters(id),
  user_id text NOT NULL REFERENCES users(id),
  answer text,
  score integer,
  FOREIGN KEY(chapter_id) REFERENCES chapters(id)
);
CREATE TABLE learning_objectives(
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  num integer NOT NULL,
  chapter_id integer NOT NULL REFERENCES chapters(id),
  user_id text NOT NULL REFERENCES users(id),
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
  user_id text NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  graded_at timestamptz,
  score integer,
  lesson text,
  CONSTRAINT valid_score CHECK (score >= 0 AND score <= 100)
);
CREATE TABLE questions(
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  eval_id integer NOT NULL REFERENCES evaluations(id),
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
  user_id text NOT NULL REFERENCES users(id),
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

CREATE TABLE login_tokens(
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id),
  token text NOT NULL,
  expires timestamptz NOT NULL
);

CREATE TABLE flashcards(
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  answer_id integer NOT NULL REFERENCES answers(id),
  user_id text NOT NULL REFERENCES users(id),
  front text NOT NULL,
  back text NOT NULL
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id),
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
  user_id text NOT NULL REFERENCES users(id),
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
  user_id text NOT NULL REFERENCES users(id),
  query_key jsonb NOT NULL,
  input_tokens integer,
  output_tokens integer,
  prompt text NOT NULL,
  response text NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_llm_apicall_log_user_id ON llm_apicall_log(user_id);

CREATE VIEW latest_evaluations AS
WITH ordered AS (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY lo_id, user_id ORDER BY graded_at DESC) row_num FROM evaluations
)
SELECT * FROM evaluations e JOIN ordered o ON e.id = o.id AND o.row_num = 1;

CREATE VIEW chapter_scores AS
SELECT c.id chapter_id, e.user_id, AVG(e.score) score FROM chapters c
LEFT JOIN learning_objectives o on c.id = o.chapter_id 
LEFT JOIN latest_evaluations e on o.id = e.lo_id
GROUP BY c.id, e.user_id;


INSERT INTO titles(name, author, price, stripe_product_id) VALUES('AWS Certified Cloud Practitioner', 'Amazon Web Services', 2999, 'prod_S6JsYFVx76aDzz');
INSERT INTO chapters(title_id, num, name, description, question) 
  SELECT id, 1, 'Introduction to Cloud Computing and AWS',
  'Learn the basics of cloud computing and get an overview of AWS and its global infrastructure.',
  'What is cloud computing and how does AWS exemplify this model in terms of service delivery and scalability?'
  FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
INSERT INTO chapters(title_id, num, name, description, question)
  SELECT id, 2,
  'AWS Core Services: Compute',
  'Explore AWS compute services like EC2 and Lambda for running applications in the cloud.',
  'How do AWS compute services, such as EC2, enable scalable and flexible application deployments? Provide an example.'
  FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
INSERT INTO chapters(title_id, num, name, description, question)
  SELECT id, 3,
  'AWS Core Services: Storage',
  'Understand AWS storage options such as S3 and EBS for storing and managing data.',
  'Compare AWS storage options like S3 and EBS. In what scenarios would you choose one over the other?'
  FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
INSERT INTO chapters(title_id, num, name, description, question)
  SELECT id, 4,
  'AWS Core Services: Databases',
  'Get to know AWS database services like RDS and DynamoDB for managing data in the cloud.',
  'What are the key differences between AWS’s relational database services and its NoSQL offerings, and how do you decide which to use?'
  FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
INSERT INTO chapters(title_id, num, name, description, question)
  SELECT id, 5,
  'AWS Core Services: Networking',
  'Learn about AWS networking tools, including VPC and Route 53, for connecting and securing resources.',
  'How do AWS networking services like VPC and Route 53 facilitate secure and efficient network management?'
  FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
INSERT INTO chapters(title_id, num, name, description, question)
  SELECT id, 6,
  'Security Fundamentals',
  'Review key AWS security concepts, including IAM, encryption, and compliance basics.',
  'Discuss some primary security practices in AWS that help protect data and maintain compliance.'
  FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
INSERT INTO chapters(title_id, num, name, description, question)
  SELECT id, 7,
  'AWS Pricing and Support',
  'Discover AWS pricing models, cost management tools, and available support plans.',
  'How do AWS’s pricing models and support plans assist organizations in managing costs and resolving technical issues?'
  FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
INSERT INTO chapters(title_id, num, name, description, question)
  SELECT id, 8,
  'Monitoring and Management',
  'See how AWS tools like CloudWatch help monitor and manage your cloud resources.',
  'What role does AWS CloudWatch play in monitoring and managing cloud resources, and why is it important?'
  FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
INSERT INTO chapters(title_id, num, name, description, question)
  SELECT id, 9,
  'Cloud Architecture Best Practices',
  'Learn best practices for designing secure, reliable, and efficient cloud solutions.',
  'Identify two best practices in designing scalable and resilient architectures on AWS and explain their benefits.'
  FROM titles WHERE name = 'AWS Certified Cloud Practitioner';

