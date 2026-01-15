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
			description:
				"Distinguish between IaaS, PaaS, and SaaS service models",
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
