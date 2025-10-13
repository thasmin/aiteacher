import { log, logError } from "../postgres/utils";
import db from "../src/lib/db/db";

/**
 * Seeds the E2E database with test data needed for E2E tests
 * Creates AWS certification title, chapters, and learning objectives
 */
async function seedE2EDatabase() {
	log("Seeding E2E database...");

	// Check if data already exists - check learning objectives instead of just title
	const existingLO = await db
		.selectFrom("learningObjectives")
		.where("slug", "=", "understand-cloud-computing-concepts")
		.selectAll()
		.executeTakeFirst();

	if (existingLO) return log("✓ Data already seeded");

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
			})
			.returningAll()
			.executeTakeFirstOrThrow();
		log(`✓ Created title: ${title.name}`);
	} else {
		log(`✓ Title already exists: ${title.name}`);
	}

	// Get or create chapter
	let chapter = await db
		.selectFrom("chapters")
		.where("slug", "=", "introduction-to-cloud-computing-and-aws")
		.where("titleId", "=", title.id)
		.selectAll()
		.executeTakeFirst();

	if (!chapter) {
		chapter = await db
			.insertInto("chapters")
			.values({
				titleId: title.id,
				name: "Introduction to Cloud Computing and AWS",
				slug: "introduction-to-cloud-computing-and-aws",
				description: "Learn the basics of cloud computing and AWS services",
				num: 1,
				question: "What do you know about cloud computing?",
			})
			.returningAll()
			.executeTakeFirstOrThrow();
		log(`✓ Created chapter: ${chapter.name}`);
	} else {
		log(`✓ Chapter already exists: ${chapter.name}`);
	}

	// Create learning objective with questions
	const lo = await db
		.insertInto("learningObjectives")
		.values({
			chapterId: chapter.id,
			name: "Understand cloud computing concepts",
			slug: "understand-cloud-computing-concepts",
			description: "Learn fundamental cloud computing concepts",
			num: 1,
			deleted: false,
			defaultLesson: `# What is Cloud Computing?

Cloud computing is the on-demand delivery of IT resources over the Internet with pay-as-you-go pricing. Instead of buying, owning, and maintaining physical data centers and servers, you can access technology services, such as computing power, storage, and databases, on an as-needed basis from a cloud provider like AWS.

## Key Benefits

1. **Cost Savings** - No upfront infrastructure costs
2. **Speed and Agility** - Resources available in minutes
3. **Global Scale** - Deploy anywhere in the world
4. **Reliability** - Built-in backup and disaster recovery`,
		})
		.returningAll()
		.executeTakeFirstOrThrow();

	log(`✓ Created learning objective: ${lo.name}`);

	// Create default questions for the learning objective
	// These are used by the default lesson (not tied to a specific evaluation)
	await db
		.insertInto("questions")
		.values([
			{
				loId: lo.id,
				evalId: null,
				text: "What is cloud computing?",
				type: "multiple_choice",
				// @ts-expect-error
				options: JSON.stringify([
					"On-demand delivery of IT resources over the Internet",
					"Physical servers in your office",
					"A type of weather phenomenon",
					"A local network storage solution",
				]),
				correctOption: 0,
				num: 1,
			},
			{
				loId: lo.id,
				evalId: null,
				text: "Which of the following is a cloud provider?",
				type: "multiple_choice",
				// @ts-expect-error
				options: JSON.stringify([
					"Microsoft Word",
					"Amazon Web Services (AWS)",
					"Adobe Photoshop",
					"Google Chrome",
				]),
				correctOption: 1,
				num: 2,
			},
		])
		.execute();

	log("✓ Created 2 default questions for learning objective");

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
