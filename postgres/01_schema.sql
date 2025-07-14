-- from better-auth generate
create table "users" (
  "id" text not null primary key,
  "name" text not null,
  "email" text not null unique,
  "emailVerified" boolean not null,
  "image" text,
  "created_at" timestamp not null,
  "updated_at" timestamp not null,
  "stripe_customer_id" text not null default '',
  "role" text not null default 'student',
  last_title_id INTEGER,
  "is_anonymous" boolean
);
create table "sessions" (
  "id" text not null primary key,
  "expires_at" timestamp not null,
  "token" text not null unique,
  "created_at" timestamp not null,
  "updated_at" timestamp not null,
  "ip_address" text,
  "user_agent" text,
  title_id INTEGER,
  "user_id" text not null references "users" ("id")
);
create table "account" (
  "id" text not null primary key,
  "accountId" text not null,
  "providerId" text not null,
  "userId" text not null references "users" ("id"),
  "accessToken" text,
  "refreshToken" text,
  "idToken" text,
  "accessTokenExpiresAt" timestamp,
  "refreshTokenExpiresAt" timestamp,
  "scope" text,
  "password" text,
  "createdAt" timestamp not null,
  "updatedAt" timestamp not null
);
create table "verification" (
  "id" text not null primary key,
  "identifier" text not null,
  "value" text not null,
  "expiresAt" timestamp not null,
  "createdAt" timestamp,
  "updatedAt" timestamp
);

CREATE TABLE magic_link_requests (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email text NOT NULL,
  ip_address text NOT NULL,
  created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_magic_link_requests_email ON magic_link_requests(email, created_at);
CREATE INDEX idx_magic_link_requests_ip ON magic_link_requests(ip_address, created_at);

CREATE TABLE titles(
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL,
  slug text NOT NULL,
  color text NOT NULL DEFAULT '#F0FFD1',
  price INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'usd',
  stripe_product_id TEXT
);
CREATE TABLE chapters(
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title_id integer NOT NULL,
  num integer NOT NULL,
  name text NOT NULL,
  slug text NOT NULL,
  description text NOT NULL DEFAULT '',
  question text NOT NULL,
  FOREIGN KEY(title_id) REFERENCES titles(id)
);

CREATE TABLE chapter_assessments(
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  chapter_id integer NOT NULL REFERENCES chapters(id),
  user_id text NOT NULL REFERENCES users(id),
  answer text,
  score integer,
  FOREIGN KEY(chapter_id) REFERENCES chapters(id)
);
CREATE TABLE learning_objectives(
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slug text NOT NULL,
  num integer NOT NULL,
  chapter_id integer NOT NULL REFERENCES chapters(id),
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

CREATE VIEW latest_evaluations AS
WITH ordered AS (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY lo_id, user_id ORDER BY graded_at DESC) row_num FROM evaluations
)
SELECT e.* FROM evaluations e JOIN ordered o ON e.id = o.id AND o.row_num = 1;

CREATE VIEW chapter_scores AS
SELECT c.id chapter_id, e.user_id, AVG(e.score) score FROM chapters c
LEFT JOIN learning_objectives o on c.id = o.chapter_id 
LEFT JOIN latest_evaluations e on o.id = e.lo_id
GROUP BY c.id, e.user_id;

CREATE INDEX chapter_assessments_user_id_idx ON chapter_assessments(user_id);
CREATE INDEX chapter_assessments_user_id_created_at_idx ON chapter_assessments(user_id, created_at);
CREATE INDEX evaluations_user_id_idx ON evaluations(user_id) WHERE graded_at IS NOT NULL;
CREATE INDEX evaluations_user_id_graded_at_idx ON evaluations(user_id, graded_at) WHERE graded_at IS NOT NULL;
CREATE VIEW latest_titles AS
WITH assessments AS
  (SELECT * FROM
     (SELECT user_id,
             created_at assess_at,
             chapter_id assess_chapter_id,
             row_number() OVER (PARTITION BY user_id ORDER BY created_at DESC) rn
      FROM chapter_assessments)
   WHERE rn = 1),
evaluations AS
  (SELECT * FROM
     (SELECT user_id,
             graded_at eval_at,
             chapter_id eval_chapter_id,
             row_number() OVER (PARTITION BY user_id ORDER BY graded_at DESC) rn
      FROM evaluations e
      JOIN learning_objectives lo ON e.lo_id = lo.id
      WHERE graded_at IS NOT NULL)
   WHERE rn = 1),
last_chapters AS (
  SELECT
    COALESCE(a.user_id, e.user_id) AS user_id,
    CASE
      WHEN COALESCE(e.eval_at, a.assess_at) >= COALESCE(a.assess_at, e.eval_at)
      THEN COALESCE(e.eval_chapter_id, a.assess_chapter_id)
      ELSE COALESCE(a.assess_chapter_id, e.eval_chapter_id)
    END AS chapter_id
  FROM assessments a
  FULL OUTER JOIN evaluations e ON a.user_id = e.user_id)
SELECT user_id, title_id, t.slug
FROM last_chapters
JOIN chapters c ON c.id = chapter_id
JOIN titles t ON t.id = c.title_id;

INSERT INTO titles(name, slug, price, stripe_product_id, color)
  VALUES('AWS Certified Cloud Practitioner', 'aws-certified-cloud-practitioner', 2999, 'prod_S6JsYFVx76aDzz', '#F0FFD1');
INSERT INTO chapters(title_id, num, name, slug, description, question) 
  SELECT id, 1, 'Introduction to Cloud Computing and AWS', 'introduction-to-cloud-computing-and-aws',
  'Learn the basics of cloud computing and get an overview of AWS and its global infrastructure.',
  'What is cloud computing and how does AWS exemplify this model in terms of service delivery and scalability?'
  FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
INSERT INTO chapters(title_id, num, name, slug, description, question)
  SELECT id, 2,
  'AWS Core Services: Compute',
  'aws-core-services-compute',
  'Explore AWS compute services like EC2 and Lambda for running applications in the cloud.',
  'How do AWS compute services, such as EC2, enable scalable and flexible application deployments? Provide an example.'
  FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
INSERT INTO chapters(title_id, num, name, slug, description, question)
  SELECT id, 3,
  'AWS Core Services: Storage',
  'aws-core-services-storage',
  'Understand AWS storage options such as S3 and EBS for storing and managing data.',
  'Compare AWS storage options like S3 and EBS. In what scenarios would you choose one over the other?'
  FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
INSERT INTO chapters(title_id, num, name, slug, description, question)
  SELECT id, 4,
  'AWS Core Services: Databases',
  'aws-core-services-databases',
  'Get to know AWS database services like RDS and DynamoDB for managing data in the cloud.',
  'What are the key differences between AWS’s relational database services and its NoSQL offerings, and how do you decide which to use?'
  FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
INSERT INTO chapters(title_id, num, name, slug, description, question)
  SELECT id, 5,
  'AWS Core Services: Networking',
  'aws-core-services-networking',
  'Learn about AWS networking tools, including VPC and Route 53, for connecting and securing resources.',
  'How do AWS networking services like VPC and Route 53 facilitate secure and efficient network management?'
  FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
INSERT INTO chapters(title_id, num, name, slug, description, question)
  SELECT id, 6,
  'Security Fundamentals',
  'security-fundamentals',
  'Review key AWS security concepts, including IAM, encryption, and compliance basics.',
  'Discuss some primary security practices in AWS that help protect data and maintain compliance.'
  FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
INSERT INTO chapters(title_id, num, name, slug, description, question)
  SELECT id, 7,
  'AWS Pricing and Support',
  'aws-pricing-and-support',
  'Discover AWS pricing models, cost management tools, and available support plans.',
  'How do AWS’s pricing models and support plans assist organizations in managing costs and resolving technical issues?'
  FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
INSERT INTO chapters(title_id, num, name, slug, description, question)
  SELECT id, 8,
  'Monitoring and Management',
  'monitoring-and-management',
  'See how AWS tools like CloudWatch help monitor and manage your cloud resources.',
  'What role does AWS CloudWatch play in monitoring and managing cloud resources, and why is it important?'
  FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
INSERT INTO chapters(title_id, num, name, slug, description, question)
  SELECT id, 9,
  'Cloud Architecture Best Practices',
  'cloud-architecture-best-practices',
  'Learn best practices for designing secure, reliable, and efficient cloud solutions.',
  'Identify two best practices in designing scalable and resilient architectures on AWS and explain their benefits.'
  FROM titles WHERE name = 'AWS Certified Cloud Practitioner';

INSERT INTO titles(name, slug, price, stripe_product_id, color)
  VALUES('AWS Certified AI Practitioner', 'aws-certified-ai-practitioner', 2999, '', '#E2FFFF');
INSERT INTO chapters(title_id, num, name, slug, description, question) 
  SELECT id, 1, 'AWS AI and Machine Learning Services', 'aws-ai-and-machine-learning-services',
  'Overview of AWS AI/ML services, differences between pretrained vs custom, infrastructure, shared responsibility, service selection.',
  'Which AWS AI or machine learning services have you used so far? List each service and briefly describe the problem you solved with it.'
  FROM titles WHERE name = 'AWS Certified AI Practitioner';
INSERT INTO chapters(title_id, num, name, slug, description, question) 
  SELECT id, 2, 'Framing Machine Learning Problems', 'framing-machine-learning-problems',
  'Translate business objectives into ML problem statements; choose learning approaches; define targets, metrics, and success criteria.',
  'Have you ever taken a real-world problem and formulated it as an ML problem? Describe the scenario, the type of ML you chose, and how you measured success.'
  FROM titles WHERE name = 'AWS Certified AI Practitioner';
INSERT INTO chapters(title_id, num, name, slug, description, question) 
  SELECT id, 3, 'Formulating Data Requirements', 'formulating-data-requirements',
  'Identify and gather structured/unstructured data, formats, labelling, dataset splits; explore AWS storage, privacy, encryption, and governance best practices.',
  'What types of data sources and storage solutions have you worked with in past ML projects? How did you clean, label, and partition your datasets?'
  FROM titles WHERE name = 'AWS Certified AI Practitioner';
INSERT INTO chapters(title_id, num, name, slug, description, question) 
  SELECT id, 4, 'Exploring and Visualizing Data', 'exploring-and-visualizing-data',
  'Apply EDA: summary statistics, missing values, outliers, correlations; use SageMaker Data Wrangler and QuickSight to visualize and derive insights.',
  'Which EDA methods or visualization tools have you used? Share an example insight you discovered through your analysis.'
  FROM titles WHERE name = 'AWS Certified AI Practitioner';
INSERT INTO chapters(title_id, num, name, slug, description, question) 
  SELECT id, 5, 'Developing Machine Learning Models on AWS', 'developing-machine-learning-models-on-aws',
  'Select algorithms, train and tune with SageMaker, use Autopilot for AutoML, and manage experiments, hyperparameters, and model evaluation.',
  'Have you trained ML models using AWS SageMaker or any other framework? Describe your workflow for choosing an algorithm and tuning its hyperparameters.'
  FROM titles WHERE name = 'AWS Certified AI Practitioner';
INSERT INTO chapters(title_id, num, name, slug, description, question) 
  SELECT id, 6, 'Operationalizing ML Solutions', 'operationalizing-ml-solutions',
  'Deploy models with endpoints, batch or serverless; implement monitoring, CI/CD, security, VPC, cost optimization via SageMaker and AWS tools.',
  'Have you deployed ML models to production on AWS? Outline your deployment architecture, monitoring approach, and how you managed costs.'
  FROM titles WHERE name = 'AWS Certified AI Practitioner';
