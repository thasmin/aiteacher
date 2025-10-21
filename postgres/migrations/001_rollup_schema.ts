import { type Kysely, sql } from "kysely";

/**
 * Rollup migration: Captures the complete current schema state
 *
 * This migration represents the consolidated state of all 21 previous migrations.
 * It's used as the starting point for new databases to avoid replaying the entire
 * migration history. All existing databases are already at this state.
 */

// biome-ignore lint/suspicious/noExplicitAny: recommended by Kysely docs, needed for seed
export async function up(db: Kysely<any>): Promise<void> {
	// Create extensions
	await sql`CREATE EXTENSION IF NOT EXISTS vector`.execute(db);

	// Create base tables (from better-auth)
	await db.schema
		.createTable("users")
		.ifNotExists()
		.addColumn("id", "text", (col) => col.primaryKey())
		.addColumn("name", "text", (col) => col.notNull())
		.addColumn("email", "text", (col) => col.notNull().unique())
		.addColumn("emailVerified", "boolean", (col) => col.notNull())
		.addColumn("image", "text")
		.addColumn("created_at", "timestamp", (col) => col.notNull())
		.addColumn("updated_at", "timestamp", (col) => col.notNull())
		.addColumn("stripe_customer_id", "text", (col) =>
			col.notNull().defaultTo(sql`''`),
		)
		.addColumn("role", "text", (col) => col.notNull().defaultTo(sql`'student'`))
		.addColumn("last_title_id", "integer")
		.addColumn("is_anonymous", "boolean")
		.execute();

	await db.schema
		.createTable("sessions")
		.ifNotExists()
		.addColumn("id", "text", (col) => col.primaryKey())
		.addColumn("expires_at", "timestamp", (col) => col.notNull())
		.addColumn("token", "text", (col) => col.notNull().unique())
		.addColumn("created_at", "timestamp", (col) => col.notNull())
		.addColumn("updated_at", "timestamp", (col) => col.notNull())
		.addColumn("ip_address", "text")
		.addColumn("user_agent", "text")
		.addColumn("title_id", "integer")
		.addColumn("user_id", "text", (col) => col.notNull().references("users.id"))
		.execute();

	await db.schema
		.createTable("account")
		.ifNotExists()
		.addColumn("id", "text", (col) => col.primaryKey())
		.addColumn("account_id", "text", (col) => col.notNull())
		.addColumn("provider_id", "text", (col) => col.notNull())
		.addColumn("user_id", "text", (col) => col.notNull().references("users.id"))
		.addColumn("access_token", "text")
		.addColumn("refresh_token", "text")
		.addColumn("id_token", "text")
		.addColumn("access_token_expires_at", "timestamp")
		.addColumn("refresh_token_expires_at", "timestamp")
		.addColumn("scope", "text")
		.addColumn("password", "text")
		.addColumn("created_at", "timestamp", (col) => col.notNull())
		.addColumn("updated_at", "timestamp", (col) => col.notNull())
		.execute();

	await db.schema
		.createTable("verification")
		.ifNotExists()
		.addColumn("id", "text", (col) => col.primaryKey())
		.addColumn("identifier", "text", (col) => col.notNull())
		.addColumn("value", "text", (col) => col.notNull())
		.addColumn("expires_at", "timestamp", (col) => col.notNull())
		.addColumn("created_at", "timestamp")
		.addColumn("updated_at", "timestamp")
		.execute();

	await db.schema
		.createTable("magic_link_requests")
		.ifNotExists()
		.addColumn("id", "serial", (col) => col.primaryKey())
		.addColumn("email", "text", (col) => col.notNull())
		.addColumn("ip_address", "text", (col) => col.notNull())
		.addColumn("created_at", "timestamp", (col) =>
			col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`),
		)
		.execute();

	await db.schema
		.createIndex("idx_magic_link_requests_email")
		.ifNotExists()
		.on("magic_link_requests")
		.columns(["email", "created_at"])
		.execute();

	await db.schema
		.createIndex("idx_magic_link_requests_ip")
		.ifNotExists()
		.on("magic_link_requests")
		.columns(["ip_address", "created_at"])
		.execute();

	// Core schema tables
	await db.schema
		.createTable("titles")
		.ifNotExists()
		.addColumn("id", "serial", (col) => col.primaryKey())
		.addColumn("name", "text", (col) => col.notNull())
		.addColumn("slug", "text", (col) => col.notNull())
		.addColumn("color", "text", (col) =>
			col.notNull().defaultTo(sql`'#F0FFD1'`),
		)
		.addColumn("price", "integer", (col) => col.notNull())
		.addColumn("currency", "text", (col) => col.notNull().defaultTo(sql`'usd'`))
		.addColumn("stripe_product_id", "text")
		.addColumn("tags", sql`text array`, (col) =>
			col.notNull().defaultTo(sql`'{}'`),
		)
		.addColumn("ord", "integer", (col) => col.notNull())
		.execute();

	await db.schema
		.createTable("chapters")
		.ifNotExists()
		.addColumn("id", "serial", (col) => col.primaryKey())
		.addColumn("title_id", "integer", (col) =>
			col.notNull().references("titles.id"),
		)
		.addColumn("num", "integer", (col) => col.notNull())
		.addColumn("name", "text", (col) => col.notNull())
		.addColumn("slug", "text", (col) => col.notNull())
		.addColumn("description", "text", (col) => col.notNull().defaultTo(sql`''`))
		.addColumn("question", "text", (col) => col.notNull())
		.execute();

	await db.schema
		.createIndex("chapters_title_id_idx")
		.ifNotExists()
		.on("chapters")
		.column("title_id")
		.execute();

	await db.schema
		.createTable("chapter_assessments")
		.ifNotExists()
		.addColumn("id", "serial", (col) => col.primaryKey())
		.addColumn("created_at", "timestamptz", (col) =>
			col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`),
		)
		.addColumn("chapter_id", "integer", (col) =>
			col.notNull().references("chapters.id"),
		)
		.addColumn("user_id", "text", (col) => col.notNull().references("users.id"))
		.addColumn("answer", "text")
		.addColumn("score", "integer")
		.addColumn("knowledge_gap", "text")
		.execute();

	await db.schema
		.createIndex("chapter_assessments_user_id_idx")
		.ifNotExists()
		.on("chapter_assessments")
		.column("user_id")
		.execute();

	await db.schema
		.createIndex("chapter_assessments_user_id_created_at_idx")
		.ifNotExists()
		.on("chapter_assessments")
		.columns(["user_id", "created_at"])
		.execute();

	await db.schema
		.createTable("learning_objectives")
		.ifNotExists()
		.addColumn("id", "serial", (col) => col.primaryKey())
		.addColumn("slug", "text", (col) => col.notNull())
		.addColumn("num", "integer", (col) => col.notNull())
		.addColumn("chapter_id", "integer", (col) =>
			col.notNull().references("chapters.id"),
		)
		.addColumn("name", "text", (col) => col.notNull())
		.addColumn("description", "text", (col) => col.notNull())
		.addColumn("deleted", "boolean", (col) =>
			col.notNull().defaultTo(sql`false`),
		)
		.addColumn("default_lesson", "text", (col) =>
			col.notNull().defaultTo(sql`''`),
		)
		.addUniqueConstraint("learning_objectives_chapter_id_num_unique", [
			"chapter_id",
			"num",
		])
		.execute();

	await db.schema
		.createTable("evaluations")
		.ifNotExists()
		.addColumn("id", "serial", (col) => col.primaryKey())
		.addColumn("lo_id", "integer", (col) =>
			col.notNull().references("learning_objectives.id"),
		)
		.addColumn("user_id", "text", (col) => col.notNull().references("users.id"))
		.addColumn("created_at", "timestamptz", (col) =>
			col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`),
		)
		.addColumn("graded_at", "timestamptz")
		.addColumn("score", "integer")
		.addColumn("lesson", "text")
		.addColumn("knowledge_gap", "text")
		.addCheckConstraint("valid_score", sql`score >= 0 AND score <= 100`)
		.execute();

	await db.schema
		.createIndex("evaluations_user_id_idx")
		.ifNotExists()
		.on("evaluations")
		.column("user_id")
		.where(sql`graded_at`, "is not", null)
		.execute();

	await db.schema
		.createIndex("evaluations_user_id_graded_at_idx")
		.ifNotExists()
		.on("evaluations")
		.columns(["user_id", "graded_at"])
		.where(sql`graded_at`, "is not", null)
		.execute();

	await db.schema
		.createTable("questions")
		.ifNotExists()
		.addColumn("id", "serial", (col) => col.primaryKey())
		.addColumn("eval_id", "integer", (col) => col.references("evaluations.id"))
		.addColumn("lo_id", "integer", (col) =>
			col.references("learning_objectives.id"),
		)
		.addColumn("text", "text", (col) => col.notNull())
		.addColumn("num", "integer")
		.addColumn("type", "text", (col) => col.notNull())
		.addColumn("options", "jsonb")
		.addColumn("correct_option", "integer")
		.addCheckConstraint(
			"valid_multiple_choice",
			sql`(type = 'multiple_choice' AND options IS NOT NULL AND correct_option IS NOT NULL) OR
        (type = 'short_answer' AND (options IS NULL AND correct_option IS NULL))`,
		)
		.addCheckConstraint(
			"questions_eval_or_lo_check",
			sql`(eval_id IS NOT NULL AND lo_id IS NULL) OR (eval_id IS NULL AND lo_id IS NOT NULL)`,
		)
		.execute();

	await db.schema
		.createTable("answers")
		.ifNotExists()
		.addColumn("id", "serial", (col) => col.primaryKey())
		.addColumn("question_id", "integer", (col) =>
			col.notNull().references("questions.id"),
		)
		.addColumn("user_id", "text", (col) => col.notNull().references("users.id"))
		.addColumn("answer_text", "text")
		.addColumn("selected_option", "integer")
		.addColumn("is_correct", "boolean")
		.addColumn("score", "integer")
		.addColumn("feedback", "text")
		.addColumn("is_complete", "boolean", (col) =>
			col.notNull().defaultTo(sql`true`),
		)
		.addCheckConstraint(
			"valid_answer",
			sql`(answer_text IS NOT NULL AND selected_option IS NULL AND is_correct IS NULL) OR
        (answer_text IS NULL AND selected_option IS NOT NULL AND is_correct IS NOT NULL)`,
		)
		.execute();

	await db.schema
		.createTable("flashcards")
		.ifNotExists()
		.addColumn("id", "serial", (col) => col.primaryKey())
		.addColumn("chapter_id", "integer", (col) =>
			col.notNull().references("chapters.id"),
		)
		.addColumn("user_id", "text", (col) => col.references("users.id"))
		.addColumn("front", "text", (col) => col.notNull())
		.addColumn("back", "text", (col) => col.notNull())
		.addColumn("justification", "text", (col) =>
			col.notNull().defaultTo(sql`''`),
		)
		.execute();

	await db.schema
		.createIndex("idx_flashcards_chapter_id")
		.ifNotExists()
		.on("flashcards")
		.column("chapter_id")
		.execute();

	await db.schema
		.createIndex("idx_flashcards_chapter_id_user_id")
		.ifNotExists()
		.on("flashcards")
		.columns(["chapter_id", "user_id"])
		.execute();

	await db.schema
		.createTable("subscriptions")
		.ifNotExists()
		.addColumn("id", "serial", (col) => col.primaryKey())
		.addColumn("user_id", "text", (col) => col.notNull().references("users.id"))
		.addColumn("stripe_subscription_id", "text", (col) =>
			col.notNull().unique(),
		)
		.addColumn("plan_type", "text", (col) => col.notNull())
		.addColumn("status", "text", (col) => col.notNull())
		.addColumn("current_period_start", "timestamptz", (col) => col.notNull())
		.addColumn("current_period_end", "timestamptz", (col) => col.notNull())
		.addColumn("cancellation_date", "timestamptz")
		.addColumn("payment_method_id", "text")
		.addColumn("created_at", "timestamptz", (col) =>
			col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`),
		)
		.addColumn("updated_at", "timestamptz", (col) =>
			col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`),
		)
		.addCheckConstraint(
			"valid_status",
			sql`status IN ('active', 'inactive', 'past_due', 'canceled', 'trialing', 'incomplete', 'incomplete_expired')`,
		)
		.execute();

	await db.schema
		.createIndex("idx_subscriptions_user_id")
		.ifNotExists()
		.on("subscriptions")
		.column("user_id")
		.execute();

	await db.schema
		.createIndex("idx_subscriptions_stripe_subscription_id")
		.ifNotExists()
		.on("subscriptions")
		.column("stripe_subscription_id")
		.execute();

	await db.schema
		.createTable("title_purchases")
		.ifNotExists()
		.addColumn("id", "serial", (col) => col.primaryKey())
		.addColumn("user_id", "text", (col) => col.notNull().references("users.id"))
		.addColumn("title_id", "integer", (col) =>
			col.notNull().references("titles.id"),
		)
		.addColumn("stripe_checkout_session_id", "text")
		.addColumn("stripe_payment_intent_id", "text")
		.addColumn("amount_paid", "integer", (col) => col.notNull())
		.addColumn("currency", "text", (col) => col.notNull().defaultTo(sql`'usd'`))
		.addColumn("status", "text", (col) =>
			col.notNull().defaultTo(sql`'pending'`),
		)
		.addColumn("purchased_at", "timestamptz", (col) =>
			col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`),
		)
		.addCheckConstraint(
			"valid_status",
			sql`status IN ('pending', 'complete', 'failed', 'refunded')`,
		)
		.addUniqueConstraint("title_purchases_user_id_title_id_unique", [
			"user_id",
			"title_id",
		])
		.execute();

	await db.schema
		.createIndex("idx_title_purchases_user_id")
		.ifNotExists()
		.on("title_purchases")
		.column("user_id")
		.execute();

	await db.schema
		.createIndex("idx_title_purchases_title_id")
		.ifNotExists()
		.on("title_purchases")
		.column("title_id")
		.execute();

	await db.schema
		.createTable("goals")
		.ifNotExists()
		.addColumn("id", "serial", (col) => col.primaryKey())
		.addColumn("user_id", "text", (col) => col.notNull())
		.addColumn("title_id", "integer", (col) => col.notNull())
		.addColumn("target_date", "date", (col) => col.notNull())
		.addColumn("created_at", "timestamptz", (col) =>
			col.notNull().defaultTo(sql`NOW()`),
		)
		.addColumn("updated_at", "timestamptz", (col) =>
			col.notNull().defaultTo(sql`NOW()`),
		)
		.addUniqueConstraint("goals_user_id_title_id_unique", [
			"user_id",
			"title_id",
		])
		.execute();

	await db.schema
		.createIndex("goals_user_id_title_id_idx")
		.ifNotExists()
		.on("goals")
		.columns(["user_id", "title_id"])
		.execute();

	await db.schema
		.createTable("practice_exam_questions")
		.ifNotExists()
		.addColumn("id", "serial", (col) => col.primaryKey())
		.addColumn("title_id", "integer", (col) =>
			col.notNull().references("titles.id"),
		)
		.addColumn("question_text", "text", (col) => col.notNull())
		.addColumn("answer_a", "text", (col) => col.notNull())
		.addColumn("answer_b", "text", (col) => col.notNull())
		.addColumn("answer_c", "text", (col) => col.notNull())
		.addColumn("answer_d", "text", (col) => col.notNull())
		.addColumn("answer_e", "text", (col) => col.notNull())
		.addColumn("correct_answer", sql`integer[]`, (col) => col.notNull())
		.addColumn("embedding", sql`vector(1536)`)
		.addColumn("created_at", "timestamptz", (col) =>
			col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`),
		)
		.addColumn("updated_at", "timestamptz", (col) =>
			col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`),
		)
		.addCheckConstraint(
			"practice_exam_questions_correct_answer_check",
			sql`array_length(correct_answer, 1) >= 1 AND correct_answer <@ ARRAY[0,1,2,3,4]`,
		)
		.execute();

	await db.schema
		.createIndex("idx_practice_exam_questions_title_id")
		.ifNotExists()
		.on("practice_exam_questions")
		.column("title_id")
		.execute();

	await sql`CREATE INDEX IF NOT EXISTS idx_practice_exam_questions_embedding ON practice_exam_questions USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100)`.execute(
		db,
	);

	await db.schema
		.createTable("analytics_events")
		.ifNotExists()
		.addColumn("id", "serial", (col) => col.primaryKey())
		.addColumn("event_type", "text", (col) => col.notNull())
		.addColumn("user_id", "text", (col) => col.notNull().references("users.id"))
		.addColumn("created_at", "timestamptz", (col) =>
			col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`),
		)
		.addColumn("metadata", "jsonb", (col) =>
			col.notNull().defaultTo(sql`'{}'::jsonb`),
		)
		.addColumn("processed", "boolean", (col) =>
			col.notNull().defaultTo(sql`false`),
		)
		.execute();

	await db.schema
		.createIndex("idx_analytics_events_user_id")
		.ifNotExists()
		.on("analytics_events")
		.column("user_id")
		.execute();

	await db.schema
		.createIndex("idx_analytics_events_event_type")
		.ifNotExists()
		.on("analytics_events")
		.column("event_type")
		.execute();

	await db.schema
		.createIndex("idx_analytics_events_created_at")
		.ifNotExists()
		.on("analytics_events")
		.column("created_at")
		.execute();

	await db.schema
		.createIndex("idx_analytics_events_processed")
		.ifNotExists()
		.on("analytics_events")
		.column("processed")
		.where("processed", "=", false)
		.execute();

	// Create views (use raw SQL for complex window functions)
	await sql`
    CREATE OR REPLACE VIEW has_access AS (
      SELECT u.id user_id, c.id chapter_id, u.role = 'admin' OR c.num <= 1 OR tp.id IS NOT NULL OR s.id IS NOT NULL has_access
      FROM chapters c
      CROSS JOIN users u
      LEFT JOIN title_purchases tp ON tp.title_id = c.title_id AND tp.user_id = u.id AND tp.status = 'complete'
      LEFT JOIN subscriptions s ON s.user_id = u.id
      GROUP BY u.id, c.id, has_access
    )
  `.execute(db);

	await sql`
    CREATE OR REPLACE VIEW latest_evaluations AS
    WITH ordered AS (
      SELECT id, ROW_NUMBER() OVER (PARTITION BY lo_id, user_id ORDER BY graded_at DESC) row_num FROM evaluations
      WHERE graded_at IS NOT NULL
    )
    SELECT e.* FROM evaluations e JOIN ordered o ON e.id = o.id AND o.row_num = 1
  `.execute(db);

	await sql`
    CREATE OR REPLACE VIEW chapter_scores AS
    SELECT c.id chapter_id, e.user_id, AVG(e.score) score FROM chapters c
    LEFT JOIN learning_objectives o on c.id = o.chapter_id
    LEFT JOIN latest_evaluations e on o.id = e.lo_id
    GROUP BY c.id, e.user_id
  `.execute(db);

	await sql`
    CREATE OR REPLACE VIEW latest_titles AS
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
    JOIN titles t ON t.id = c.title_id
  `.execute(db);

	// Create pgboss schema
	await sql`CREATE SCHEMA IF NOT EXISTS pgboss`.execute(db);
	await sql`COMMENT ON SCHEMA pgboss IS 'Schema for pg-boss job queue system'`.execute(
		db,
	);

	// Insert seed data
	await db
		.insertInto("titles")
		.values({
			name: "AWS Certified Cloud Practitioner",
			slug: "aws-certified-cloud-practitioner",
			price: 2999,
			stripe_product_id: "prod_S6JsYFVx76aDzz",
			color: "#F0FFD1",
			tags: ["AWS"],
			ord: 1,
		})
		.execute();

	await db
		.insertInto("chapters")
		.values({
			title_id: 1,
			num: 1,
			name: "Introduction to Cloud Computing and AWS",
			slug: "introduction-to-cloud-computing-and-aws",
			description:
				"Learn the basics of cloud computing and get an overview of AWS and its global infrastructure.",
			question:
				"What is cloud computing and how does AWS exemplify this model in terms of service delivery and scalability?",
		})
		.execute();

	await db
		.insertInto("chapters")
		.values({
			title_id: 1,
			num: 2,
			name: "AWS Core Services: Compute",
			slug: "aws-core-services-compute",
			description:
				"Explore AWS compute services like EC2 and Lambda for running applications in the cloud.",
			question:
				"How do AWS compute services, such as EC2, enable scalable and flexible application deployments? Provide an example.",
		})
		.execute();

	await db
		.insertInto("chapters")
		.values({
			title_id: 1,
			num: 3,
			name: "AWS Core Services: Storage",
			slug: "aws-core-services-storage",
			description:
				"Understand AWS storage options such as S3 and EBS for storing and managing data.",
			question:
				"Compare AWS storage options like S3 and EBS. In what scenarios would you choose one over the other?",
		})
		.execute();

	await db
		.insertInto("chapters")
		.values({
			title_id: 1,
			num: 4,
			name: "AWS Core Services: Databases",
			slug: "aws-core-services-databases",
			description:
				"Get to know AWS database services like RDS and DynamoDB for managing data in the cloud.",
			question:
				"What are the key differences between AWS's relational database services and its NoSQL offerings, and how do you decide which to use?",
		})
		.execute();

	await db
		.insertInto("chapters")
		.values({
			title_id: 1,
			num: 5,
			name: "AWS Core Services: Networking",
			slug: "aws-core-services-networking",
			description:
				"Learn about AWS networking tools, including VPC and Route 53, for connecting and securing resources.",
			question:
				"How do AWS networking services like VPC and Route 53 facilitate secure and efficient network management?",
		})
		.execute();

	await db
		.insertInto("chapters")
		.values({
			title_id: 1,
			num: 6,
			name: "Security Fundamentals",
			slug: "security-fundamentals",
			description:
				"Review key AWS security concepts, including IAM, encryption, and compliance basics.",
			question:
				"Discuss some primary security practices in AWS that help protect data and maintain compliance.",
		})
		.execute();

	await db
		.insertInto("chapters")
		.values({
			title_id: 1,
			num: 7,
			name: "AWS Pricing and Support",
			slug: "aws-pricing-and-support",
			description:
				"Discover AWS pricing models, cost management tools, and available support plans.",
			question:
				"How do AWS's pricing models and support plans assist organizations in managing costs and resolving technical issues?",
		})
		.execute();

	await db
		.insertInto("chapters")
		.values({
			title_id: 1,
			num: 8,
			name: "Monitoring and Management",
			slug: "monitoring-and-management",
			description:
				"See how AWS tools like CloudWatch help monitor and manage your cloud resources.",
			question:
				"What role does AWS CloudWatch play in monitoring and managing cloud resources, and why is it important?",
		})
		.execute();

	await db
		.insertInto("chapters")
		.values({
			title_id: 1,
			num: 9,
			name: "Cloud Architecture Best Practices",
			slug: "cloud-architecture-best-practices",
			description:
				"Learn best practices for designing secure, reliable, and efficient cloud solutions.",
			question:
				"Identify two best practices in designing scalable and resilient architectures on AWS and explain their benefits.",
		})
		.execute();

	await db
		.insertInto("titles")
		.values({
			name: "AWS Certified AI Practitioner",
			slug: "aws-certified-ai-practitioner",
			price: 2999,
			stripe_product_id: "",
			color: "#E2FFFF",
			tags: ["AWS"],
			ord: 2,
		})
		.execute();

	await db
		.insertInto("chapters")
		.values({
			title_id: 2,
			num: 1,
			name: "AWS AI and Machine Learning Services",
			slug: "aws-ai-and-machine-learning-services",
			description:
				"Overview of AWS AI/ML services, differences between pretrained vs custom, infrastructure, shared responsibility, service selection.",
			question:
				"Which AWS AI or machine learning services have you used so far? List each service and briefly describe the problem you solved with it.",
		})
		.execute();

	await db
		.insertInto("chapters")
		.values({
			title_id: 2,
			num: 2,
			name: "Framing Machine Learning Problems",
			slug: "framing-machine-learning-problems",
			description:
				"Translate business objectives into ML problem statements; choose learning approaches; define targets, metrics, and success criteria.",
			question:
				"Have you ever taken a real-world problem and formulated it as an ML problem? Describe the scenario, the type of ML you chose, and how you measured success.",
		})
		.execute();

	await db
		.insertInto("chapters")
		.values({
			title_id: 2,
			num: 3,
			name: "Formulating Data Requirements",
			slug: "formulating-data-requirements",
			description:
				"Identify and gather structured/unstructured data, formats, labelling, dataset splits; explore AWS storage, privacy, encryption, and governance best practices.",
			question:
				"What types of data sources and storage solutions have you worked with in past ML projects? How did you clean, label, and partition your datasets?",
		})
		.execute();

	await db
		.insertInto("chapters")
		.values({
			title_id: 2,
			num: 4,
			name: "Exploring and Visualizing Data",
			slug: "exploring-and-visualizing-data",
			description:
				"Apply EDA: summary statistics, missing values, outliers, correlations; use SageMaker Data Wrangler and QuickSight to visualize and derive insights.",
			question:
				"Which EDA methods or visualization tools have you used? Share an example insight you discovered through your analysis.",
		})
		.execute();

	await db
		.insertInto("chapters")
		.values({
			title_id: 2,
			num: 5,
			name: "Developing Machine Learning Models on AWS",
			slug: "developing-machine-learning-models-on-aws",
			description:
				"Select algorithms, train and tune with SageMaker, use Autopilot for AutoML, and manage experiments, hyperparameters, and model evaluation.",
			question:
				"Have you trained ML models using AWS SageMaker or any other framework? Describe your workflow for choosing an algorithm and tuning its hyperparameters.",
		})
		.execute();

	await db
		.insertInto("chapters")
		.values({
			title_id: 2,
			num: 6,
			name: "Operationalizing ML Solutions",
			slug: "operationalizing-ml-solutions",
			description:
				"Deploy models with endpoints, batch or serverless; implement monitoring, CI/CD, security, VPC, cost optimization via SageMaker and AWS tools.",
			question:
				"Have you deployed ML models to production on AWS? Outline your deployment architecture, monitoring approach, and how you managed costs.",
		})
		.execute();
}

export async function down(): Promise<void> {}
