import { sql } from "kysely";
import { log, logError } from "../postgres/utils";
import { e2eDb as db } from "./db";

/**
 * Seeds the E2E database with test data needed for E2E tests
 * Creates AWS certification title with ALU content (zones, ALUs, LOs, questions)
 */
async function seedE2EDatabase() {
	log("Seeding E2E database...");

	// Check if data already exists
	const existingZone = await db
		.selectFrom("zones")
		.innerJoin("titles", "titles.id", "zones.titleId")
		.where("titles.slug", "=", "aws-certified-cloud-practitioner")
		.selectAll("zones")
		.executeTakeFirst();

	if (existingZone) return log("✓ Data already seeded");

	// Get or create title
	let title = await db
		.selectFrom("titles")
		.where("slug", "=", "aws-certified-cloud-practitioner")
		.selectAll()
		.executeTakeFirst();

	if (!title) {
		title = await db
			.insertInto("titles")
			.values({
				name: "AWS Certified Cloud Practitioner",
				slug: "aws-certified-cloud-practitioner",
				price: 2999,
				currency: "USD",
				color: "#FF9900",
				ord: 1,
				tags: ["aws", "cloud", "certification"],
				contentModel: "alu",
			})
			.returningAll()
			.executeTakeFirstOrThrow();
		log(`✓ Created title: ${title.name}`);
	} else {
		// Update to ALU content model if not already
		await db
			.updateTable("titles")
			.set({ contentModel: "alu" })
			.where("id", "=", title.id)
			.execute();
		log(`✓ Title already exists: ${title.name}`);
	}

	// Create a zone
	const zone = await db
		.insertInto("zones")
		.values({
			titleId: title.id,
			num: 1,
			name: "Cloud Fundamentals",
			slug: "cloud-fundamentals",
			description: "Learn the fundamental concepts of cloud computing",
		})
		.returningAll()
		.executeTakeFirstOrThrow();

	log(`✓ Created zone: ${zone.name}`);

	// Create an ALU
	const alu = await db
		.insertInto("alus")
		.values({
			zoneId: zone.id,
			num: 1,
			name: "What is Cloud Computing?",
			slug: "what-is-cloud-computing",
			scenario: `# Introduction to Cloud Computing

Cloud computing is the on-demand delivery of IT resources over the Internet with pay-as-you-go pricing. Instead of buying, owning, and maintaining physical data centers and servers, you can access technology services from a cloud provider like Amazon Web Services (AWS).

## Key Characteristics

1. **On-demand self-service**: Provision computing capabilities as needed automatically
2. **Broad network access**: Available over the network via standard mechanisms
3. **Resource pooling**: Provider's resources are pooled to serve multiple consumers
4. **Rapid elasticity**: Capabilities can be elastically provisioned and released
5. **Measured service**: Resource usage is monitored, controlled, and reported

## Cloud Service Models

- **IaaS (Infrastructure as a Service)**: Virtual machines, storage, networks
- **PaaS (Platform as a Service)**: Development platforms, databases
- **SaaS (Software as a Service)**: Complete applications`,
			// @ts-expect-error - JSONB type
			coreConcepts: JSON.stringify([
				"On-demand resource provisioning",
				"Pay-as-you-go pricing",
				"Elasticity and scalability",
			]),
			// @ts-expect-error - JSONB type
			keyLearningPoints: JSON.stringify([
				"Cloud computing eliminates the need for physical infrastructure",
				"Resources are accessed over the internet",
				"Costs are based on actual usage",
			]),
		})
		.returningAll()
		.executeTakeFirstOrThrow();

	log(`✓ Created ALU: ${alu.name}`);

	// Create learning objectives
	const lo1 = await db
		.insertInto("aluLearningObjectives")
		.values({
			aluId: alu.id,
			num: 1,
			name: "Understand cloud computing fundamentals",
			description:
				"Explain what cloud computing is and its key characteristics",
			successCriteria: [
				"Define cloud computing",
				"List the five essential characteristics",
				"Explain the benefits over traditional IT",
			],
		})
		.returningAll()
		.executeTakeFirstOrThrow();

	const lo2 = await db
		.insertInto("aluLearningObjectives")
		.values({
			aluId: alu.id,
			num: 2,
			name: "Identify cloud service models",
			description: "Distinguish between IaaS, PaaS, and SaaS service models",
			successCriteria: [
				"Define IaaS and provide examples",
				"Define PaaS and provide examples",
				"Define SaaS and provide examples",
			],
		})
		.returningAll()
		.executeTakeFirstOrThrow();

	log(`✓ Created ${2} learning objectives`);

	// Create questions
	const q1 = await db
		.insertInto("aluQuestions")
		.values({
			aluId: alu.id,
			num: 1,
			text: "What is the primary benefit of cloud computing's pay-as-you-go pricing model?",
			// @ts-expect-error - JSONB type
			options: JSON.stringify([
				"You only pay for the resources you actually use",
				"You get unlimited resources for a fixed monthly fee",
				"Hardware is always free in the cloud",
				"You must pay upfront for all resources",
			]),
			correctOption: 0,
			hint: "Think about how traditional IT infrastructure costs work compared to cloud costs.",
		})
		.returningAll()
		.executeTakeFirstOrThrow();

	const q2 = await db
		.insertInto("aluQuestions")
		.values({
			aluId: alu.id,
			num: 2,
			text: "Which of the following is an example of Infrastructure as a Service (IaaS)?",
			// @ts-expect-error - JSONB type
			options: JSON.stringify([
				"Microsoft Office 365",
				"Amazon EC2 virtual machines",
				"Salesforce CRM",
				"Google Docs",
			]),
			correctOption: 1,
			hint: "IaaS provides the most basic cloud resources like virtual machines and storage.",
		})
		.returningAll()
		.executeTakeFirstOrThrow();

	const q3 = await db
		.insertInto("aluQuestions")
		.values({
			aluId: alu.id,
			num: 3,
			text: "Which characteristic of cloud computing allows you to quickly scale resources up or down based on demand?",
			// @ts-expect-error - JSONB type
			options: JSON.stringify([
				"Measured service",
				"Resource pooling",
				"Rapid elasticity",
				"Broad network access",
			]),
			correctOption: 2,
			hint: "This characteristic is about the ability to grow or shrink your resources quickly.",
		})
		.returningAll()
		.executeTakeFirstOrThrow();

	log(`✓ Created ${3} questions`);

	// Create question-LO weight mappings
	await db
		.insertInto("questionLoWeights")
		.values([
			{ questionId: q1.id, loId: lo1.id, weight: 1.0 },
			{ questionId: q2.id, loId: lo2.id, weight: 1.0 },
			{ questionId: q3.id, loId: lo1.id, weight: 0.7 },
			{ questionId: q3.id, loId: lo2.id, weight: 0.3 },
		])
		.execute();

	log("✓ Created question-LO weight mappings");

	// Create Zone 2 (locked) with ALUs
	const zone2 = await db
		.insertInto("zones")
		.values({
			titleId: title.id,
			num: 2,
			name: "AWS Core Services",
			slug: "aws-core-services",
			description: "Learn about EC2, S3, and other core AWS services",
		})
		.returningAll()
		.executeTakeFirstOrThrow();

	log(`✓ Created zone: ${zone2.name}`);

	// Create ALUs for Zone 2
	const alu2_1 = await db
		.insertInto("alus")
		.values({
			zoneId: zone2.id,
			num: 1,
			name: "EC2 Fundamentals",
			slug: "ec2-fundamentals",
			scenario: `# Amazon EC2 (Elastic Compute Cloud)

EC2 provides scalable computing capacity in the AWS cloud. Using EC2 eliminates the need to invest in hardware upfront.

## Key Concepts

1. **Instances**: Virtual servers running in the cloud
2. **AMIs**: Amazon Machine Images - templates for instances
3. **Instance Types**: Various CPU, memory, storage configurations
4. **Security Groups**: Virtual firewalls for instances`,
			// @ts-expect-error - JSONB type
			coreConcepts: JSON.stringify([
				"Virtual server instances",
				"Instance types and sizing",
				"Security groups",
			]),
			// @ts-expect-error - JSONB type
			keyLearningPoints: JSON.stringify([
				"EC2 provides resizable compute capacity",
				"Choose instance types based on workload",
				"Security groups control traffic",
			]),
		})
		.returningAll()
		.executeTakeFirstOrThrow();

	const alu2_2 = await db
		.insertInto("alus")
		.values({
			zoneId: zone2.id,
			num: 2,
			name: "S3 Storage",
			slug: "s3-storage",
			scenario: `# Amazon S3 (Simple Storage Service)

S3 is object storage built to store and retrieve any amount of data from anywhere.

## Key Features

1. **Buckets**: Containers for objects
2. **Objects**: Files and metadata
3. **Storage Classes**: Different tiers for cost optimization
4. **Versioning**: Keep multiple versions of objects`,
			// @ts-expect-error - JSONB type
			coreConcepts: JSON.stringify([
				"Object storage",
				"Buckets and objects",
				"Storage classes",
			]),
			// @ts-expect-error - JSONB type
			keyLearningPoints: JSON.stringify([
				"S3 provides unlimited storage",
				"Objects can be up to 5TB",
				"Different storage classes for different use cases",
			]),
		})
		.returningAll()
		.executeTakeFirstOrThrow();

	log(`✓ Created ${2} ALUs for Zone 2`);

	// Create learning objectives and questions for Zone 2 ALUs
	const lo2_1 = await db
		.insertInto("aluLearningObjectives")
		.values({
			aluId: alu2_1.id,
			num: 1,
			name: "Understand EC2 basics",
			description: "Explain EC2 instances and their configuration",
			successCriteria: ["Define EC2", "Explain instance types"],
		})
		.returningAll()
		.executeTakeFirstOrThrow();

	const lo2_2 = await db
		.insertInto("aluLearningObjectives")
		.values({
			aluId: alu2_2.id,
			num: 1,
			name: "Understand S3 basics",
			description: "Explain S3 storage concepts",
			successCriteria: ["Define S3", "Explain buckets and objects"],
		})
		.returningAll()
		.executeTakeFirstOrThrow();

	const q2_1 = await db
		.insertInto("aluQuestions")
		.values({
			aluId: alu2_1.id,
			num: 1,
			text: "What is an EC2 instance?",
			// @ts-expect-error - JSONB type
			options: JSON.stringify([
				"A virtual server in the cloud",
				"A database service",
				"A storage bucket",
				"A networking component",
			]),
			correctOption: 0,
			hint: "Think about compute resources.",
		})
		.returningAll()
		.executeTakeFirstOrThrow();

	const q2_2 = await db
		.insertInto("aluQuestions")
		.values({
			aluId: alu2_1.id,
			num: 2,
			text: "What controls inbound and outbound traffic to EC2 instances?",
			// @ts-expect-error - JSONB type
			options: JSON.stringify([
				"IAM roles",
				"Security groups",
				"S3 buckets",
				"CloudWatch",
			]),
			correctOption: 1,
			hint: "Think about virtual firewalls.",
		})
		.returningAll()
		.executeTakeFirstOrThrow();

	const q2_3 = await db
		.insertInto("aluQuestions")
		.values({
			aluId: alu2_1.id,
			num: 3,
			text: "What is an AMI?",
			// @ts-expect-error - JSONB type
			options: JSON.stringify([
				"Amazon Management Interface",
				"Amazon Machine Image",
				"AWS Monitoring Instance",
				"Application Migration Interface",
			]),
			correctOption: 1,
			hint: "Think about templates for instances.",
		})
		.returningAll()
		.executeTakeFirstOrThrow();

	const q2_4 = await db
		.insertInto("aluQuestions")
		.values({
			aluId: alu2_2.id,
			num: 1,
			text: "What is the maximum size of a single S3 object?",
			// @ts-expect-error - JSONB type
			options: JSON.stringify(["1 GB", "5 GB", "5 TB", "Unlimited"]),
			correctOption: 2,
			hint: "Think big!",
		})
		.returningAll()
		.executeTakeFirstOrThrow();

	const q2_5 = await db
		.insertInto("aluQuestions")
		.values({
			aluId: alu2_2.id,
			num: 2,
			text: "What is a bucket in S3?",
			// @ts-expect-error - JSONB type
			options: JSON.stringify([
				"A type of instance",
				"A container for objects",
				"A security policy",
				"A network configuration",
			]),
			correctOption: 1,
			hint: "Where do you store things?",
		})
		.returningAll()
		.executeTakeFirstOrThrow();

	const q2_6 = await db
		.insertInto("aluQuestions")
		.values({
			aluId: alu2_2.id,
			num: 3,
			text: "Which S3 storage class is most cost-effective for rarely accessed data?",
			// @ts-expect-error - JSONB type
			options: JSON.stringify([
				"S3 Standard",
				"S3 Intelligent-Tiering",
				"S3 Glacier",
				"S3 One Zone-IA",
			]),
			correctOption: 2,
			hint: "Think about archival storage.",
		})
		.returningAll()
		.executeTakeFirstOrThrow();

	await db
		.insertInto("questionLoWeights")
		.values([
			{ questionId: q2_1.id, loId: lo2_1.id, weight: 1.0 },
			{ questionId: q2_2.id, loId: lo2_1.id, weight: 1.0 },
			{ questionId: q2_3.id, loId: lo2_1.id, weight: 1.0 },
			{ questionId: q2_4.id, loId: lo2_2.id, weight: 1.0 },
			{ questionId: q2_5.id, loId: lo2_2.id, weight: 1.0 },
			{ questionId: q2_6.id, loId: lo2_2.id, weight: 1.0 },
		])
		.execute();

	log("✓ Created Zone 2 learning objectives, questions, and mappings");

	// Create Zone 3 (locked) with ALU
	const zone3 = await db
		.insertInto("zones")
		.values({
			titleId: title.id,
			num: 3,
			name: "Security & Compliance",
			slug: "security-compliance",
			description: "Learn about AWS security best practices and IAM",
		})
		.returningAll()
		.executeTakeFirstOrThrow();

	log(`✓ Created zone: ${zone3.name}`);

	const alu3_1 = await db
		.insertInto("alus")
		.values({
			zoneId: zone3.id,
			num: 1,
			name: "IAM Basics",
			slug: "iam-basics",
			scenario: `# AWS Identity and Access Management (IAM)

IAM enables you to manage access to AWS services and resources securely.

## Key Components

1. **Users**: Individual identities
2. **Groups**: Collections of users
3. **Roles**: Temporary credentials for entities
4. **Policies**: Permission documents`,
			// @ts-expect-error - JSONB type
			coreConcepts: JSON.stringify([
				"Users and groups",
				"Roles and policies",
				"Least privilege principle",
			]),
			// @ts-expect-error - JSONB type
			keyLearningPoints: JSON.stringify([
				"IAM is global, not regional",
				"Always use least privilege",
				"MFA adds security layer",
			]),
		})
		.returningAll()
		.executeTakeFirstOrThrow();

	log("✓ Created 1 ALU for Zone 3");

	const lo3_1 = await db
		.insertInto("aluLearningObjectives")
		.values({
			aluId: alu3_1.id,
			num: 1,
			name: "Understand IAM basics",
			description: "Explain IAM users, groups, roles, and policies",
			successCriteria: ["Define IAM components", "Explain least privilege"],
		})
		.returningAll()
		.executeTakeFirstOrThrow();

	const q3_1 = await db
		.insertInto("aluQuestions")
		.values({
			aluId: alu3_1.id,
			num: 1,
			text: "What is IAM used for?",
			// @ts-expect-error - JSONB type
			options: JSON.stringify([
				"Managing compute resources",
				"Managing access to AWS services",
				"Storing data",
				"Monitoring applications",
			]),
			correctOption: 1,
			hint: "Think about identity and access.",
		})
		.returningAll()
		.executeTakeFirstOrThrow();

	const q3_2 = await db
		.insertInto("aluQuestions")
		.values({
			aluId: alu3_1.id,
			num: 2,
			text: "What security principle should always be followed with IAM?",
			// @ts-expect-error - JSONB type
			options: JSON.stringify([
				"Give everyone admin access",
				"Least privilege",
				"Share credentials",
				"Disable MFA",
			]),
			correctOption: 1,
			hint: "Give only what's needed.",
		})
		.returningAll()
		.executeTakeFirstOrThrow();

	const q3_3 = await db
		.insertInto("aluQuestions")
		.values({
			aluId: alu3_1.id,
			num: 3,
			text: "Is IAM regional or global?",
			// @ts-expect-error - JSONB type
			options: JSON.stringify([
				"Regional",
				"Global",
				"Depends on configuration",
				"Only in US regions",
			]),
			correctOption: 1,
			hint: "IAM works everywhere.",
		})
		.returningAll()
		.executeTakeFirstOrThrow();

	await db
		.insertInto("questionLoWeights")
		.values([
			{ questionId: q3_1.id, loId: lo3_1.id, weight: 1.0 },
			{ questionId: q3_2.id, loId: lo3_1.id, weight: 1.0 },
			{ questionId: q3_3.id, loId: lo3_1.id, weight: 1.0 },
		])
		.execute();

	log("✓ Created Zone 3 learning objectives, questions, and mappings");

	// Create test users
	const testUsers = [
		{
			id: "e2e-regular-user",
			email: "regular@test.com",
			name: "Regular User",
			role: "student" as const,
		},
		{
			id: "e2e-purchased-user",
			email: "purchased@test.com",
			name: "Purchased User",
			role: "student" as const,
		},
		{
			id: "e2e-admin-user",
			email: "admin@test.com",
			name: "Admin User",
			role: "admin" as const,
		},
		{
			id: "e2e-partial-user",
			email: "partial@test.com",
			name: "Partial Progress User",
			role: "student" as const,
		},
	];

	const now = new Date();
	for (const user of testUsers) {
		await sql`INSERT INTO users (id, email, name, role, stripe_customer_id, created_at, updated_at, is_anonymous, "emailVerified")
		VALUES (${user.id}, ${user.email}, ${user.name}, ${user.role}, ${`cus_test_${user.id}`}, ${now}, ${now}, ${false}, ${false})`.execute(
			db,
		);
	}

	log(`✓ Created ${testUsers.length} test users`);

	// Create sessions for test users (token = e2e-session-{userId})
	const sessionExpiry = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // 30 days
	for (const user of testUsers) {
		await db
			.insertInto("sessions")
			.values({
				id: `session-${user.id}`,
				userId: user.id,
				token: `e2e-session-${user.id}`,
				expiresAt: sessionExpiry,
				createdAt: now,
				updatedAt: now,
			})
			.onConflict((oc) => oc.column("id").doNothing())
			.execute();
	}

	log("✓ Created sessions for test users");

	// Create a completed purchase for e2e-purchased-user
	await db
		.insertInto("titlePurchases")
		.values({
			userId: "e2e-purchased-user",
			titleId: title.id,
			stripeCheckoutSessionId: "e2e-test-checkout-session",
			stripePaymentIntentId: "e2e-test-payment-intent",
			amountPaid: 2999,
			currency: "USD",
			status: "complete",
			purchasedAt: now,
		})
		.onConflict((oc) =>
			oc.columns(["userId", "titleId"]).doUpdateSet({ status: "complete" }),
		)
		.execute();

	log("✓ Created purchase for e2e-purchased-user");

	log("✓ E2E database seeded successfully");
}

seedE2EDatabase()
	.catch((error) => {
		logError("Failed to seed E2E database:", error);
		process.exit(1);
	})
	.finally(async () => {
		await db.destroy();
	});
