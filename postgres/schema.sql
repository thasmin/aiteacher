CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE titles(
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL,
  author text NOT NULL,
  price INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'usd',
  stripe_product_id TEXT,
);
CREATE TABLE chapters(
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title_id integer NOT NULL,
  num integer NOT NULL,
  name text NOT NULL,
  question text NOT NULL,
  FOREIGN KEY(title_id) REFERENCES titles(id)
);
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
  FOREIGN KEY(chapter_id) REFERENCES chapters(id)
  UNIQUE(chapter_id, num)
);
CREATE TABLE evaluations(
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  lo_id integer NOT NULL REFERENCES learning_objectives(id),
  user_id integer NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  graded_at timestamptz
  score integer,
  lesson text,
  CONSTRAINT valid_score CHECK (score >= 0 AND score <= 100),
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

CREATE TABLE users(
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL,
  email text NOT NULL,
  stripe_customer_id text,
  last_chapter_id integer REFERENCES chapters(id),
  role text DEFAULT 'student'
);
CREATE UNIQUE INDEX users_email_unique ON users(email);
CREATE TABLE oauth(
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id),
  provider text NOT NULL,
  access_token text NOT NULL,
  refresh_token text,
  expires timestamptz,
  picture text NOT NULL,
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
  expires timestamptz NOT NULL,
);

CREATE TABLE flashcards(
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  answer_id integer NOT NULL REFERENCES answers(id),
  user_id integer NOT NULL REFERENCES users(id),
  front text NOT NULL,
  back text NOT NULL,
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
)
-- CREATE INDEX IF NOT EXISTS idx_has_access_user_id_chapter_id ON has_access(user_id, chapter_id);

-- INSERT INTO titles(name, author) VALUES('Harry Potter and the Sorcerer''s Stone', 'J.K. Rowling');
-- INSERT INTO chapters(title_id, num, name) SELECT id, 1, 'The Boy Who Lived' FROM titles; INSERT INTO learning_objectives( chapter_id, user_id, name, description) VALUES (1, 1, 'Understanding the Ordinary World', 'Students will analyze the normal life of the Dursleys and how it contrasts with the magical world.');
-- INSERT INTO learning_objectives(chapter_id, name, description) VALUES (1, 'Character Introduction', 'Students will identify and describe the main characters introduced in this chapter, including Mr. and Mrs. Dursley, and their views on magic.');
-- INSERT INTO learning_objectives(chapter_id, name, description) VALUES (1, 'Theme of Normalcy vs. Magic', 'Students will explore the theme of normalcy and the Dursleys'' fear of anything abnormal or magical.');
-- INSERT INTO learning_objectives(chapter_id, name, description) VALUES (1, 'Foreshadowing', 'Students will recognize foreshadowing elements that set the stage for Harry''s significance and the mysterious events happening around Privet Drive.');
-- INSERT INTO learning_objectives(chapter_id, name, description) VALUES (1, 'Setting the Tone', 'Students will evaluate how the author establishes the tone of the story and foreshadows the magical events to come through the descriptions of the Dursleys'' day.');
-- INSERT INTO learning_objectives(chapter_id, name, description) VALUES (1, 'Plot Development', 'Students will discuss how the introduction of magical elements incrementally builds intrigue and prepares the reader for the fantasy elements of the story.');

INSERT INTO titles(name, author) VALUES('AWS Certified Cloud Practitioner', 'Amazon Web Services');
-- chapters taken from AWS CCP exam guide
--INSERT INTO chapters(title_id, num, name) SELECT id, 1, 'Task Statement 1.1: Define the benefits of the AWS Cloud' FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
--INSERT INTO chapters(title_id, num, name) SELECT id, 1, 'Task Statement 1.2: Identify design principles of the AWS Cloud' FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
--INSERT INTO chapters(title_id, num, name) SELECT id, 1, 'Task Statement 1.3: Understand the benefits of and strategies for migration to the AWS Cloud' FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
--INSERT INTO chapters(title_id, num, name) SELECT id, 1, 'Task Statement 1.4: Understand concepts of cloud economics' FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
--INSERT INTO chapters(title_id, num, name) SELECT id, 1, 'Task Statement 2.1: Understand the AWS shared responsibility model' FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
--INSERT INTO chapters(title_id, num, name) SELECT id, 1, 'Task Statement 2.2: Understand AWS Cloud security, governance, and compliance concepts' FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
--INSERT INTO chapters(title_id, num, name) SELECT id, 1, 'Task Statement 2.3: Identify AWS access management capabilities' FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
--INSERT INTO chapters(title_id, num, name) SELECT id, 1, 'Task Statement 2.4: Identify components and resources for security' FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
--INSERT INTO chapters(title_id, num, name) SELECT id, 1, 'Task Statement 3.1: Define methods of deploying and operating in the AWS Cloud' FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
--INSERT INTO chapters(title_id, num, name) SELECT id, 1, 'Task Statement 3.2: Define the AWS global infrastructure' FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
--INSERT INTO chapters(title_id, num, name) SELECT id, 1, 'Task Statement 3.3: Identify AWS compute services' FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
--INSERT INTO chapters(title_id, num, name) SELECT id, 1, 'Task Statement 3.4: Identify AWS database services' FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
--INSERT INTO chapters(title_id, num, name) SELECT id, 1, 'Task Statement 3.5: Identify AWS network services' FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
--INSERT INTO chapters(title_id, num, name) SELECT id, 1, 'Task Statement 3.6: Identify AWS storage services' FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
--INSERT INTO chapters(title_id, num, name) SELECT id, 1, 'Task Statement 3.7: Identify AWS artificial intelligence and machine learning (AI/ML) services and analytics services' FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
--INSERT INTO chapters(title_id, num, name) SELECT id, 1, 'Task Statement 3.8: Identify services from other in-scope AWS service categories' FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
--INSERT INTO chapters(title_id, num, name) SELECT id, 1, 'Task Statement 4.1: Compare AWS pricing models' FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
--INSERT INTO chapters(title_id, num, name) SELECT id, 1, 'Task Statement 4.2: Understand resources for billing, budget, and cost management' FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
--INSERT INTO chapters(title_id, num, name) SELECT id, 1, 'Task Statement 4.3: Identify AWS technical resources and AWS Support options' FROM titles WHERE name = 'AWS Certified Cloud Practitioner';

INSERT INTO chapters(title_id, num, name, question) SELECT id, 1, 'Introduction to Cloud Computing and AWS', 'What is cloud computing and how does AWS exemplify this model in terms of service delivery and scalability?' FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
-- INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 1, 'Define cloud computing and its benefits.', 'Explain cloud computing vs. on-premises. Detail benefits: cost savings, agility, scalability, elasticity, global reach, reliability.' FROM chapters WHERE name = 'Introduction to Cloud Computing and AWS';
-- INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 2, 'Explain the different cloud service models (IaaS, PaaS, SaaS).', 'Differentiate IaaS, PaaS, and SaaS. Provide examples and discuss responsibility/control levels and appropriate use cases.' FROM chapters WHERE name = 'Introduction to Cloud Computing and AWS';
-- INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 3, 'Describe the AWS cloud platform and its global infrastructure.', 'Overview of AWS. Explain Regions and Availability Zones (AZs). Describe how AWS''s global infrastructure provides redundancy and low latency.' FROM chapters WHERE name = 'Introduction to Cloud Computing and AWS';
-- INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 4, 'Understand the core AWS services and their use cases.', 'Introduce fundamental AWS services (compute, storage, databases, networking). Briefly describe each and provide common use cases (e.g., EC2 for VMs, S3 for storage).' FROM chapters WHERE name = 'Introduction to Cloud Computing and AWS';
-- INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 5, 'Explain the shared responsibility model.', 'Define the shared responsibility model between AWS and the customer (security of vs. in the cloud). Examples: AWS manages physical security; customer secures data.' FROM chapters WHERE name = 'Introduction to Cloud Computing and AWS';

INSERT INTO chapters(title_id, num, name, question) SELECT id, 2, 'AWS Core Services: Compute', 'How do AWS compute services, such as EC2, enable scalable and flexible application deployments? Provide an example.' FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 1, 'Describe Amazon EC2 (Elastic Compute Cloud) and its features.', 'Explain EC2: virtual servers in AWS. Describe features like launching instances with different OSs.' FROM chapters WHERE name = 'AWS Core Services: Compute';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 2, 'Explain different EC2 instance types and their use cases.', 'Describe EC2 instance families (general purpose, compute optimized, etc.). Explain optimization for workloads. Provide examples.' FROM chapters WHERE name = 'AWS Core Services: Compute';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 3, 'Understand EC2 pricing models (On-Demand, Reserved, Spot).', 'Explain pricing models: On-Demand (pay-as-you-go), Reserved (long-term commitment), Spot (bid for unused capacity).' FROM chapters WHERE name = 'AWS Core Services: Compute';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 4, 'Explain Amazon EC2 Auto Scaling and its benefits.', 'Describe EC2 Auto Scaling: automatically adjusts instances based on demand for availability and cost optimization.' FROM chapters WHERE name = 'AWS Core Services: Compute';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 5, 'Describe Amazon Lambda and serverless computing.', 'Explain serverless computing and Lambda: run code without managing servers. Benefits: reduced overhead, auto-scaling.' FROM chapters WHERE name = 'AWS Core Services: Compute';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 6, 'Explain Amazon Elastic Container Service (ECS) and Amazon Elastic Kubernetes Service (EKS).', 'Describe ECS and EKS as container orchestration services. ECS is AWS proprietary, EKS is Kubernetes.' FROM chapters WHERE name = 'AWS Core Services: Compute';

INSERT INTO chapters(title_id, num, name, question) SELECT id, 3, 'AWS Core Services: Storage', 'Compare AWS storage options like S3 and EBS. In what scenarios would you choose one over the other?' FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 1, 'Describe Amazon S3 (Simple Storage Service) and its features.', 'Explain S3: object storage service. Features: scalability, durability, availability. Stores data as objects in buckets.' FROM chapters WHERE name = 'AWS Core Services: Storage';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 2, 'Explain S3 storage classes (Standard, Intelligent-Tiering, Standard Infrequent Access, Glacier, Deep Archive).', 'Detail S3 storage classes: cost, availability, retrieval time differences. Explain when to use each based on access.' FROM chapters WHERE name = 'AWS Core Services: Storage';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 3, 'Understand S3 lifecycle policies.', 'Explain S3 lifecycle policies: automate moving objects between storage classes to optimize costs.' FROM chapters WHERE name = 'AWS Core Services: Storage';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 4, 'Describe Amazon EBS (Elastic Block Storage) and its use cases.', 'Explain EBS: block-level storage for EC2. Volume types: SSD, HDD. Use cases: boot volumes, database storage.' FROM chapters WHERE name = 'AWS Core Services: Storage';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 5, 'Explain Amazon EFS (Elastic File System) and its use cases.', 'Explain EFS: scalable, shared file system for EC2. Allows multiple instances to access files.' FROM chapters WHERE name = 'AWS Core Services: Storage';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 6, 'Describe AWS Storage Gateway and its use cases.', 'Explain Storage Gateway: connects on-premises to AWS storage. Types: File, Volume, Tape. Use cases: hybrid cloud, backup.' FROM chapters WHERE name = 'AWS Core Services: Storage';

INSERT INTO chapters(title_id, num, name, question) SELECT id, 4, 'AWS Core Services: Databases', 'What are the key differences between AWS’s relational database services and its NoSQL offerings, and how do you decide which to use?' FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 1, 'Describe Amazon RDS (Relational Database Service) and its features.', 'Explain RDS: managed relational database service. Features: multiple engines, backups, scalability.' FROM chapters WHERE name = 'AWS Core Services: Databases';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 2, 'Explain different RDS database engines (MySQL, PostgreSQL, SQL Server, etc.).', 'Describe RDS database engines. Explain advantages/disadvantages.' FROM chapters WHERE name = 'AWS Core Services: Databases';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 3, 'Understand Amazon DynamoDB and NoSQL databases.', 'Explain DynamoDB: managed NoSQL database. Characteristics: flexible schemas, scalability.' FROM chapters WHERE name = 'AWS Core Services: Databases';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 4, 'Explain Amazon Aurora and its benefits.', 'Explain Aurora: MySQL/PostgreSQL-compatible. Benefits: performance, availability, durability.' FROM chapters WHERE name = 'AWS Core Services: Databases';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 5, 'Describe Amazon Redshift and data warehousing.', 'Explain Redshift: petabyte-scale data warehouse. Use for business intelligence and analytics.' FROM chapters WHERE name = 'AWS Core Services: Databases';

INSERT INTO chapters(title_id, num, name, question) SELECT id, 5, 'AWS Core Services: Networking', 'How do AWS networking services like VPC and Route 53 facilitate secure and efficient network management?' FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 1, 'Describe Amazon VPC (Virtual Private Cloud) and its components.', 'Explain VPC: isolated section of AWS. Components: subnets, route tables, internet/NAT gateways.' FROM chapters WHERE name = 'AWS Core Services: Networking';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 2, 'Explain subnets, route tables, and security groups.', 'Explain subnets (divide VPC), route tables (traffic routes), security groups (virtual firewalls).' FROM chapters WHERE name = 'AWS Core Services: Networking';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 3, 'Understand Network Access Control Lists (NACLs).', 'Explain NACLs: additional subnet security layer. Differences: security groups (stateful), NACLs (stateless).' FROM chapters WHERE name = 'AWS Core Services: Networking';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 4, 'Describe AWS Direct Connect and VPN connections.', 'Explain Direct Connect: dedicated network to AWS. VPN connections: secure connections over the internet.' FROM chapters WHERE name = 'AWS Core Services: Networking';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 5, 'Explain Amazon Route 53 and DNS services.', 'Explain Route 53: scalable Domain Name System (DNS).' FROM chapters WHERE name = 'AWS Core Services: Networking';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 6, 'Describe AWS CloudFront and Content Delivery Networks (CDNs).', 'Explain CloudFront: content delivery network (CDN). Caches content at edge locations for performance.' FROM chapters WHERE name = 'AWS Core Services: Networking';

INSERT INTO chapters(title_id, num, name, question) SELECT id, 6, 'Security Fundamentals', 'Discuss some primary security practices in AWS that help protect data and maintain compliance.' FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 1, 'Explain the AWS Shared Responsibility Model for security.', 'Reinforce Shared Responsibility Model. AWS handles infrastructure; customer secures data/applications.' FROM chapters WHERE name = 'Security Fundamentals';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 2, 'Describe AWS Identity and Access Management (IAM) and its features.', 'Explain IAM: manages access to AWS services. Features: users, groups, roles, policies.' FROM chapters WHERE name = 'Security Fundamentals';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 3, 'Understand IAM users, groups, roles, and policies.', 'Define IAM users, groups, roles, and policies (permissions).' FROM chapters WHERE name = 'Security Fundamentals';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 4, 'Explain multi-factor authentication (MFA).', 'Explain MFA: extra security layer.' FROM chapters WHERE name = 'Security Fundamentals';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 5, 'Describe AWS security services such as AWS Shield, AWS WAF, and AWS KMS.', 'Overview of AWS Shield (DDoS), AWS WAF (web firewall), AWS KMS (key management).' FROM chapters WHERE name = 'Security Fundamentals';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 6, 'Understand AWS compliance programs (e.g., SOC, PCI DSS, HIPAA).', 'Explain AWS compliance: SOC, PCI DSS, HIPAA.' FROM chapters WHERE name = 'Security Fundamentals';

INSERT INTO chapters(title_id, num, name, question) SELECT id, 7, 'AWS Pricing and Support', 'How do AWS’s pricing models and support plans assist organizations in managing costs and resolving technical issues?' FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 1, 'Understand AWS pricing models for various services.', 'Explain pay-as-you-go, reserved instances, spot instances, savings plans.' FROM chapters WHERE name = 'AWS Pricing and Support';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 2, 'Explain AWS Cost Explorer and AWS Budgets.', 'Describe Cost Explorer (visualize/manage costs) and AWS Budgets (set budgets/alerts).' FROM chapters WHERE name = 'AWS Pricing and Support';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 3, 'Describe the AWS Free Tier.', 'Explain AWS Free Tier: free access to services for a limited time.' FROM chapters WHERE name = 'AWS Pricing and Support';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 4, 'Understand AWS Support plans and their features.', 'Describe Support plans (Basic, Developer, Business, Enterprise) and features/response times.' FROM chapters WHERE name = 'AWS Pricing and Support';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 5, 'Explain the AWS Marketplace.', 'Describe AWS Marketplace: software listings from vendors.' FROM chapters WHERE name = 'AWS Pricing and Support';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 6, 'Describe the AWS Well-Architected Framework.', 'Introduce the Well-Architected Framework. Pillars: Operational Excellence, Security, Reliability, Performance Efficiency, Cost Optimization.' FROM chapters WHERE name = 'AWS Pricing and Support';

INSERT INTO chapters(title_id, num, name, question) SELECT id, 8, 'Monitoring and Management', 'What role does AWS CloudWatch play in monitoring and managing cloud resources, and why is it important?' FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 1, 'Describe Amazon CloudWatch and its features.', 'Explain CloudWatch: monitoring/observability. Features: metrics, alarms, logs.' FROM chapters WHERE name = 'Monitoring and Management';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 2, 'Explain CloudWatch metrics, alarms, and logs.', 'Describe metrics (performance data), alarms (notifications), logs (centralized log management).' FROM chapters WHERE name = 'Monitoring and Management';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 3, 'Understand AWS CloudTrail and its use for auditing.', 'Explain CloudTrail: records API calls for auditing and security.' FROM chapters WHERE name = 'Monitoring and Management';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 4, 'Explain AWS Trusted Advisor and its recommendations.', 'Explain Trusted Advisor: recommendations for optimization (cost, security, fault tolerance).' FROM chapters WHERE name = 'Monitoring and Management';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 5, 'Describe AWS Systems Manager and its capabilities.', 'Explain Systems Manager: unified resource management (automation, patching).' FROM chapters WHERE name = 'Monitoring and Management';

INSERT INTO chapters(title_id, num, name, question) SELECT id, 9, 'Cloud Architecture Best Practices', 'Identify two best practices in designing scalable and resilient architectures on AWS and explain their benefits.' FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 1, 'Understand the principles of a well-architected cloud application.', 'Emphasize designing with Well-Architected Framework principles (performance, security, reliability, cost).' FROM chapters WHERE name = 'Cloud Architecture Best Practices';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 2, 'Explain scalability, elasticity, and fault tolerance.', 'Define scalability (handle load), elasticity (auto-adjust), fault tolerance (withstand failures).' FROM chapters WHERE name = 'Cloud Architecture Best Practices';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 3, 'Describe how to design highly available systems on AWS.', 'Explain designing for high availability: redundancy, failover, load balancing.' FROM chapters WHERE name = 'Cloud Architecture Best Practices';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 4, 'Understand disaster recovery strategies.', 'Explain disaster recovery strategies: backup/restore, pilot light, warm standby, multi-site.' FROM chapters WHERE name = 'Cloud Architecture Best Practices';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 5, 'Explain the importance of cost optimization.', 'Emphasize continuous cost optimization: right-sizing, reserved/spot instances.' FROM chapters WHERE name = 'Cloud Architecture Best Practices';

INSERT INTO chapters(title_id, num, name, question) SELECT id, 10, 'Preparing for the AWS Cloud Practitioner Exam', 'What strategies would you recommend for effectively preparing for the AWS Certified Cloud Practitioner exam?' FROM titles WHERE name = 'AWS Certified Cloud Practitioner';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 1, 'Understand the exam format and question types.', 'Overview of exam format: question count, time, types (multiple choice, etc.).' FROM chapters WHERE name = 'Cloud Architecture Best Practices';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 2, 'Review key concepts and services.', 'Comprehensive review of key concepts/services.' FROM chapters WHERE name = 'Cloud Architecture Best Practices';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 3, 'Provide practice questions and answers.', 'Practice questions with detailed explanations.' FROM chapters WHERE name = 'Cloud Architecture Best Practices';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 4, 'Offer tips and strategies for exam success.', 'Exam preparation and test-taking strategies.' FROM chapters WHERE name = 'Cloud Architecture Best Practices';
--INSERT INTO learning_objectives(chapter_id, num, name, description) SELECT id, 5, 'Point to additional resources and study materials.', 'List of AWS documentation, training courses, practice exams.' FROM chapters WHERE name = 'Cloud Architecture Best Practices';
