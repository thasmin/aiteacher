import { sql } from "kysely";
import { testDb } from "./test-db";

const getUniqueId = () =>
	`${Date.now()}-${Math.random().toString(36).substring(2, 11)}-${process.hrtime.bigint()}`;

export async function createTestUser(
	overrides: Partial<{
		id: string;
		email: string;
		name: string;
		role: string;
		stripeCustomerId: string;
		isAnonymous: boolean;
		createdAt: Date;
		updatedAt: Date;
	}> = {},
) {
	const now = new Date();
	const uniqueId = getUniqueId();
	const defaultUser = {
		id: `test-user-${uniqueId}`,
		email: `test-${uniqueId}@example.com`,
		name: "Test User",
		role: "student",
		stripeCustomerId: `cus_test_${uniqueId}`,
		emailVerified: true,
		isAnonymous: overrides.isAnonymous || false,
		createdAt: now,
		updatedAt: now,
		...overrides,
	};
	await sql`INSERT INTO users (id, email, name, role, stripe_customer_id, created_at, updated_at, is_anonymous, "emailVerified")
	VALUES (
		${defaultUser.id},
		${defaultUser.email},
		${defaultUser.name},
		${defaultUser.role},
		${defaultUser.stripeCustomerId},
		${defaultUser.createdAt},
		${defaultUser.updatedAt},
		${defaultUser.isAnonymous},
		${defaultUser.emailVerified}
	)`.execute(testDb);
	return testDb
		.selectFrom("users")
		.where("id", "=", defaultUser.id)
		.selectAll()
		.executeTakeFirstOrThrow();
}

export async function createTestTitle(
	overrides: Partial<{
		name: string;
		slug: string;
		price: number;
		currency: string;
		color: string;
		ord: number;
		tags: string[];
		contentModel: "legacy" | "alu";
	}> = {},
) {
	const uniqueId = getUniqueId();
	const defaultTitle = {
		name: `Test Title ${uniqueId}`,
		slug: `test-title-${uniqueId}`,
		price: 2999,
		currency: "USD",
		color: "#007bff",
		ord: 1,
		tags: ["test"],
		contentModel: overrides.contentModel ?? "legacy",
		...overrides,
	};

	const result = await testDb
		.insertInto("titles")
		.values(defaultTitle)
		.returningAll()
		.executeTakeFirstOrThrow();

	return result;
}

export async function createTestChapter(
	titleId: number,
	overrides: Partial<{
		name: string;
		slug: string;
		description: string;
		num: number;
	}> = {},
) {
	const uniqueId = getUniqueId();
	const defaultChapter = {
		titleId,
		name: `Test Chapter ${uniqueId}`,
		slug: `test-chapter-${uniqueId}`,
		description: "Test chapter description",
		num: 1,
		...overrides,
	};

	const result = await testDb
		.insertInto("chapters")
		.values(defaultChapter)
		.returningAll()
		.executeTakeFirstOrThrow();

	return result;
}

export async function createTestLearningObjective(
	chapterId: number,
	overrides: Partial<{
		name: string;
		slug: string;
		description: string;
		num: number;
		deleted: boolean;
		defaultLesson: string;
	}> = {},
) {
	const uniqueId = getUniqueId();

	// Get the next available num for this chapter to avoid conflicts
	const existingCount = await testDb
		.selectFrom("learningObjectives")
		.select(testDb.fn.count<number>("id").as("count"))
		.where("chapterId", "=", chapterId)
		.executeTakeFirst();

	const nextNum = (existingCount?.count || 0) + 1;

	const defaultLO = {
		chapterId,
		name: `Test LO ${uniqueId}`,
		slug: `test-lo-${uniqueId}`,
		description: "Test learning objective description",
		num: nextNum,
		deleted: false,
		defaultLesson: "Test default lesson content",
		...overrides,
	};

	const result = await testDb
		.insertInto("learningObjectives")
		.values(defaultLO)
		.returningAll()
		.executeTakeFirstOrThrow();

	return result;
}

export async function createTestEvaluation(
	userId: string,
	loId: number,
	overrides: Partial<{
		lesson: string;
		knowledgeGap: string | null;
		chapterId: number;
		completedAt: Date | null;
	}> = {},
) {
	// Get chapterId from the learning objective if not provided
	const chapterId = await testDb
		.selectFrom("learningObjectives")
		.select("chapterId")
		.where("id", "=", loId)
		.executeTakeFirstOrThrow()
		.then((r) => r.chapterId);

	const defaultEval = {
		userId,
		loId,
		chapterId,
		lesson: overrides.lesson ?? "Test lesson content",
		knowledgeGap: overrides.knowledgeGap ?? "Test knowledge gap content",
		completedAt: overrides.completedAt ?? null,
		...overrides,
	};

	const result = await testDb
		.insertInto("evaluations")
		.values(defaultEval)
		.returningAll()
		.executeTakeFirstOrThrow();

	return result;
}

export async function createChapterReviewEvaluation(
	userId: string,
	chapterId: number,
	overrides: Partial<{
		lesson: string;
		knowledgeGap: string | null;
		completedAt: Date | null;
	}> = {},
) {
	const defaultEval = {
		userId,
		chapterId,
		lesson: overrides.lesson ?? "Test lesson content",
		knowledgeGap: overrides.knowledgeGap ?? "Test knowledge gap content",
		completedAt: overrides.completedAt ?? null,
		...overrides,
	};

	const result = await testDb
		.insertInto("evaluations")
		.values(defaultEval)
		.returningAll()
		.executeTakeFirstOrThrow();

	return result;
}

export async function createTestQuestion(
	evalId: number,
	overrides: Partial<{
		text: string;
		type: "multiple_choice";
		options: string[];
		correctOption: number;
		num: number;
	}> = {},
) {
	const uniqueId = getUniqueId();
	const question = {
		evalId,
		text: overrides.text || `Test question ${uniqueId}`,
		type: "multiple_choice" as const,
		options: overrides.options || ["A", "B", "C", "D"],
		correctOption: overrides.correctOption ?? 0,
		num: overrides.num || 1,
	};
	const result = await sql`
		INSERT INTO questions (eval_id, text, type, options, correct_option, num)
		VALUES (${question.evalId}, ${question.text}, ${question.type}, ${JSON.stringify(question.options)}::jsonb, ${question.correctOption}, ${question.num})
		RETURNING *
	`.execute(testDb);
	return result.rows[0] as {
		id: number;
		evalId: number;
		text: string;
		num: number;
		type: "multiple_choice";
		options: string[];
		correctOption: number;
	};
}

export async function createDefaultQuestion(
	loId: number,
	overrides: Partial<{
		text: string;
		type: "multiple_choice";
		options: string[];
		correctOption: number;
		num: number;
	}> = {},
) {
	const uniqueId = getUniqueId();
	const question = {
		loId,
		text: overrides.text || `Test question ${uniqueId}`,
		type: "multiple_choice" as const,
		options: overrides.options || ["A", "B", "C", "D"],
		correctOption: overrides.correctOption ?? 0,
		num: overrides.num || 1,
	};
	const result = await sql`
		INSERT INTO questions (lo_id, text, type, options, correct_option, num)
		VALUES (${question.loId}, ${question.text}, ${question.type}, ${JSON.stringify(question.options)}::jsonb, ${question.correctOption}, ${question.num})
		RETURNING *
	`.execute(testDb);
	return result.rows[0] as {
		id: number;
		evalId: number;
		text: string;
		num: number;
		type: "multiple_choice";
		options: string[];
		correctOption: number;
	};
}

export async function createTestFlashcard(
	chapterId: number,
	userId?: string,
	overrides: Partial<{
		front: string;
		back: string;
		justification: string;
	}> = {},
) {
	const uniqueId = getUniqueId();
	const defaultFlashcard = {
		chapterId,
		userId: userId || null,
		front: `Test flashcard front ${uniqueId}`,
		back: `Test flashcard back ${uniqueId}`,
		justification: "Test justification",
		...overrides,
	};

	const result = await testDb
		.insertInto("flashcards")
		.values(defaultFlashcard)
		.returningAll()
		.executeTakeFirstOrThrow();

	return result;
}

export async function createTestSession(
	userOrUserId: string | { id: string },
	overrides: Partial<{
		id: string;
		token: string;
		expiresAt: Date;
		ipAddress: string;
		userAgent: string;
		titleId: number;
	}> = {},
) {
	const userId =
		typeof userOrUserId === "string" ? userOrUserId : userOrUserId.id;
	const uniqueId = getUniqueId();
	const now = new Date();
	const defaultSession = {
		id: `test-session-${uniqueId}`,
		token: `test-token-${uniqueId}`,
		expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000), // 24 hours from now
		createdAt: now,
		updatedAt: now,
		ipAddress: "127.0.0.1",
		userAgent: "test-user-agent",
		userId,
		...overrides,
	};

	const result = await sql`
		INSERT INTO sessions (id, token, expires_at, created_at, updated_at, ip_address, user_agent, user_id)
		VALUES (${defaultSession.id}, ${defaultSession.token}, ${defaultSession.expiresAt}, ${defaultSession.createdAt}, ${defaultSession.updatedAt}, ${defaultSession.ipAddress}, ${defaultSession.userAgent}, ${defaultSession.userId})
		RETURNING *
	`.execute(testDb);

	return result.rows[0] as {
		id: string;
		token: string;
		expires_at: Date;
		created_at: Date;
		updated_at: Date;
		ip_address: string;
		user_agent: string;
		user_id: string;
	};
}

export async function createTestAnswer(
	questionId: number,
	userId: string,
	overrides: Partial<{
		feedback: string | null;
		answerText: string;
		selectedOption: number;
		isCorrect: boolean;
		isComplete: boolean;
	}> = {},
) {
	const defaultAnswer = {
		questionId,
		userId,
		answerText: overrides.answerText ?? null,
		feedback: overrides.feedback ?? null,
		isCorrect: overrides.isCorrect ?? false,
		selectedOption: overrides.selectedOption ?? 0,
		isComplete: overrides.isComplete ?? true,
	};

	const result = await testDb
		.insertInto("answers")
		.values(defaultAnswer)
		.returningAll()
		.executeTakeFirstOrThrow();

	return result;
}

export async function createTestSubscription(
	userId: string,
	overrides: Partial<{
		stripeSubscriptionId: string;
		planType: string;
		status: string;
		currentPeriodStart: Date;
		currentPeriodEnd: Date;
		cancellationDate: Date | null;
		paymentMethodId: string | null;
	}> = {},
) {
	const uniqueId = getUniqueId();
	const now = new Date();
	const defaultSubscription = {
		userId,
		stripeSubscriptionId:
			overrides.stripeSubscriptionId || `sub_test_${uniqueId}`,
		planType: overrides.planType || "monthly",
		status: overrides.status || "active",
		currentPeriodStart: overrides.currentPeriodStart || now,
		currentPeriodEnd:
			overrides.currentPeriodEnd ||
			new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000), // 30 days from now
		cancellationDate:
			overrides.cancellationDate !== undefined
				? overrides.cancellationDate
				: null,
		paymentMethodId:
			overrides.paymentMethodId !== undefined
				? overrides.paymentMethodId
				: `pm_test_${uniqueId}`,
		createdAt: now,
		updatedAt: now,
	};

	const result = await testDb
		.insertInto("subscriptions")
		.values(defaultSubscription)
		.returningAll()
		.executeTakeFirstOrThrow();

	return result;
}

export async function createTestTitlePurchase(
	userId: string,
	titleId: number,
	overrides: Partial<{
		stripeCheckoutSessionId: string | null;
		stripePaymentIntentId: string | null;
		amountPaid: number;
		currency: string;
		status: "pending" | "complete" | "failed" | "refunded";
	}> = {},
) {
	const uniqueId = getUniqueId();
	const now = new Date();
	const defaultPurchase = {
		userId,
		titleId,
		stripeCheckoutSessionId:
			overrides.stripeCheckoutSessionId !== undefined
				? overrides.stripeCheckoutSessionId
				: `cs_test_${uniqueId}`,
		stripePaymentIntentId:
			overrides.stripePaymentIntentId !== undefined
				? overrides.stripePaymentIntentId
				: `pi_test_${uniqueId}`,
		amountPaid: overrides.amountPaid ?? 999,
		currency: overrides.currency ?? "USD",
		status: overrides.status ?? "complete",
		purchasedAt: now,
	};

	const result = await testDb
		.insertInto("titlePurchases")
		.values(defaultPurchase)
		.returningAll()
		.executeTakeFirstOrThrow();

	return result;
}

export async function createTestAnalyticsEvent(
	userId: string,
	overrides: Partial<{
		eventType: string;
		metadata: Record<string, unknown>;
		processed: boolean;
		createdAt: Date;
	}> = {},
) {
	const defaultEvent = {
		userId,
		eventType: overrides.eventType ?? "test_event",
		metadata: overrides.metadata,
		processed: overrides.processed ?? false,
		createdAt: overrides.createdAt ?? new Date(),
	} as any;

	const result = await testDb
		.insertInto("analyticsEvents")
		.values(defaultEvent)
		.returningAll()
		.executeTakeFirstOrThrow();

	return result;
}

// ALU Model Helpers

export async function createTestZone(
	titleId: number,
	overrides: Partial<{
		num: number;
		name: string;
		slug: string;
		description: string;
	}> = {},
) {
	const uniqueId = getUniqueId();
	const defaultZone = {
		titleId,
		num: overrides.num ?? 1,
		name: overrides.name ?? `Test Zone ${uniqueId}`,
		slug: overrides.slug ?? `test-zone-${uniqueId}`,
		description: overrides.description ?? "Test zone description",
	};

	const result = await testDb
		.insertInto("zones")
		.values(defaultZone)
		.returningAll()
		.executeTakeFirstOrThrow();

	return result;
}

export async function createTestAlu(
	zoneId: number,
	overrides: Partial<{
		num: number;
		name: string;
		slug: string;
		scenario: string;
	}> = {},
) {
	const uniqueId = getUniqueId();
	const defaultAlu = {
		zoneId,
		num: overrides.num ?? 1,
		name: overrides.name ?? `Test ALU ${uniqueId}`,
		slug: overrides.slug ?? `test-alu-${uniqueId}`,
		scenario: overrides.scenario ?? "Test scenario text for the ALU.",
	};

	const result = await testDb
		.insertInto("alus")
		.values(defaultAlu)
		.returningAll()
		.executeTakeFirstOrThrow();

	return result;
}

export async function createTestAluLO(
	aluId: number,
	overrides: Partial<{
		num: number;
		name: string;
		description: string;
	}> = {},
) {
	const uniqueId = getUniqueId();
	const defaultLO = {
		aluId,
		num: overrides.num ?? 1,
		name: overrides.name ?? `Test ALU LO ${uniqueId}`,
		description:
			overrides.description ?? "Test ALU learning objective description",
	};

	const result = await testDb
		.insertInto("aluLearningObjectives")
		.values(defaultLO)
		.returningAll()
		.executeTakeFirstOrThrow();

	return result;
}

export async function createTestAluQuestion(
	aluId: number,
	overrides: Partial<{
		num: number;
		text: string;
		options: string[];
		correctOption: number;
	}> = {},
) {
	const uniqueId = getUniqueId();
	const options = overrides.options ?? [
		"Option A",
		"Option B",
		"Option C",
		"Option D",
	];

	const result = await testDb
		.insertInto("aluQuestions")
		.values({
			aluId,
			num: overrides.num ?? 1,
			text: overrides.text ?? `Test ALU question ${uniqueId}`,
			// JSON.stringify for jsonb column, cast to satisfy TypeScript
			options: JSON.stringify(options) as unknown as string[],
			correctOption: overrides.correctOption ?? 0,
		})
		.returningAll()
		.executeTakeFirstOrThrow();

	return result;
}

export async function createTestQuestionLoWeight(
	questionId: number,
	loId: number,
	weight = 1.0,
) {
	const result = await testDb
		.insertInto("questionLoWeights")
		.values({ questionId, loId, weight })
		.returningAll()
		.executeTakeFirstOrThrow();

	return result;
}

export async function createTestAluSession(
	aluId: number,
	userId: string,
	overrides: Partial<{
		lessonViewedAt: Date | null;
		completedAt: Date | null;
		startedAt: Date | null;
	}> = {},
) {
	const result = await testDb
		.insertInto("aluSessions")
		.values({
			aluId,
			userId,
			startedAt: overrides.startedAt ?? new Date(),
			lessonViewedAt: overrides.lessonViewedAt ?? null,
			completedAt: overrides.completedAt ?? null,
		})
		.onConflict((oc) =>
			oc.columns(["aluId", "userId"]).doUpdateSet({
				lessonViewedAt: overrides.lessonViewedAt ?? null,
				completedAt: overrides.completedAt ?? null,
			}),
		)
		.returningAll()
		.executeTakeFirstOrThrow();

	return result;
}

export async function createTestKnowledgeGapScore(
	userId: string,
	loId: number,
	overrides: Partial<{
		score: number;
		lastAnsweredAt: Date;
		answerCount: number;
	}> = {},
) {
	const result = await testDb
		.insertInto("knowledgeGapScores")
		.values({
			userId,
			loId,
			score: overrides.score ?? 0.5,
			lastAnsweredAt: overrides.lastAnsweredAt ?? new Date(),
			answerCount: overrides.answerCount ?? 1,
		})
		.returningAll()
		.executeTakeFirstOrThrow();

	return result;
}

export async function createTestAluFlashcard(
	aluId: number,
	userId?: string,
	overrides: Partial<{
		front: string;
		back: string;
		justification: string;
	}> = {},
) {
	const uniqueId = getUniqueId();
	const defaultFlashcard = {
		aluId,
		chapterId: null,
		userId: userId || null,
		front: `Test ALU flashcard front ${uniqueId}`,
		back: `Test ALU flashcard back ${uniqueId}`,
		justification: "Test justification",
		...overrides,
	};

	const result = await testDb
		.insertInto("flashcards")
		.values(defaultFlashcard)
		.returningAll()
		.executeTakeFirstOrThrow();

	return result;
}

export async function createTestAluAnswer(
	sessionId: number,
	questionId: number,
	overrides: Partial<{
		selectedOption: number;
		isCorrect: boolean;
		confidence: number;
		feedback: string | null;
		isComplete: boolean;
	}> = {},
) {
	const result = await testDb
		.insertInto("aluAnswers")
		.values({
			sessionId,
			questionId,
			selectedOption: overrides.selectedOption ?? 0,
			isCorrect: overrides.isCorrect ?? false,
			confidence: overrides.confidence ?? 3,
			feedback: overrides.feedback ?? null,
			isComplete: overrides.isComplete ?? false,
		})
		.returningAll()
		.executeTakeFirstOrThrow();

	return result;
}

export async function setLatestTitle(userId: string, titleId: number) {
	// Get the title with its content model
	const title = await testDb
		.selectFrom("titles")
		.select(["slug", "contentModel"])
		.where("id", "=", titleId)
		.executeTakeFirstOrThrow();

	// The latest_titles view is populated automatically based on user activity.
	// For legacy content: based on evaluations
	// For ALU content: based on alu_sessions
	// We need to create the appropriate underlying data.

	if (title.contentModel === "alu") {
		// For ALU content, we need to create an ALU session to populate the view
		// First, find an ALU for this title
		const alu = await testDb
			.selectFrom("alus as a")
			.innerJoin("zones as z", "z.id", "a.zoneId")
			.select("a.id")
			.where("z.titleId", "=", titleId)
			.executeTakeFirst();

		if (alu) {
			// Create or update an ALU session with startedAt
			await testDb
				.insertInto("aluSessions")
				.values({
					aluId: alu.id,
					userId,
					startedAt: new Date(),
					completedAt: null,
					lessonViewedAt: null,
				})
				.onConflict((oc) =>
					oc.columns(["aluId", "userId"]).doUpdateSet({
						startedAt: new Date(),
					}),
				)
				.execute();
		}
		// If no ALU exists, the view won't have data, but that's expected for "no-zones" test
	} else {
		// For legacy content, we need to create an evaluation
		// First, find a learning objective for this title
		const lo = await testDb
			.selectFrom("learningObjectives as lo")
			.innerJoin("chapters as c", "c.id", "lo.chapterId")
			.select(["lo.id", "c.id as chapterId"])
			.where("c.titleId", "=", titleId)
			.executeTakeFirst();

		if (lo) {
			// Create an evaluation to populate the view
			await testDb
				.insertInto("evaluations")
				.values({
					userId,
					loId: lo.id,
					chapterId: lo.chapterId,
					lesson: "Test lesson for setLatestTitle",
					completedAt: new Date(),
				})
				.execute();
		}
	}

	return { userId, titleId, slug: title.slug };
}
