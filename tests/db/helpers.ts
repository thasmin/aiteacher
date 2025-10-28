import type { Kysely } from "kysely";
import { sql } from "kysely";
import type { DB } from "../../src/lib/db/types";
import { testDb } from "./test-db";

const getUniqueId = () =>
	`${Date.now()}-${Math.random().toString(36).substring(2, 11)}-${process.hrtime.bigint()}`;

export class TestHelpers {
	constructor(private db: Kysely<DB>) {}

	async createUser(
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
		)`.execute(this.db);
		return this.db
			.selectFrom("users")
			.where("id", "=", defaultUser.id)
			.selectAll()
			.executeTakeFirstOrThrow();
	}

	async createTitle(
		overrides: Partial<{
			name: string;
			slug: string;
			price: number;
			currency: string;
			color: string;
			ord: number;
			tags: string[];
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
			...overrides,
		};

		const result = await this.db
			.insertInto("titles")
			.values(defaultTitle)
			.returningAll()
			.executeTakeFirstOrThrow();

		return result;
	}

	async createChapter(
		titleId: number,
		overrides: Partial<{
			name: string;
			slug: string;
			description: string;
			num: number;
			question: string;
		}> = {},
	) {
		const uniqueId = getUniqueId();
		const defaultChapter = {
			titleId,
			name: `Test Chapter ${uniqueId}`,
			slug: `test-chapter-${uniqueId}`,
			description: "Test chapter description",
			num: 1,
			question: "What is this chapter about?",
			...overrides,
		};

		const result = await this.db
			.insertInto("chapters")
			.values(defaultChapter)
			.returningAll()
			.executeTakeFirstOrThrow();

		return result;
	}

	async createLearningObjective(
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
		const existingCount = await this.db
			.selectFrom("learningObjectives")
			.select(this.db.fn.count<number>("id").as("count"))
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

		const result = await this.db
			.insertInto("learningObjectives")
			.values(defaultLO)
			.returningAll()
			.executeTakeFirstOrThrow();

		return result;
	}

	async createEvaluation(
		userId: string,
		loId: number,
		overrides: Partial<{
			lesson: string;
			knowledgeGap: string;
			score: number | null;
			gradedAt: Date;
		}> = {},
	) {
		const defaultEval = {
			userId,
			loId,
			lesson: overrides.lesson ?? "Test lesson content",
			knowledgeGap: overrides.knowledgeGap ?? "Test knowledge gap content",
			score: 85,
			gradedAt: new Date(),
			...overrides,
		};

		const result = await this.db
			.insertInto("evaluations")
			.values(defaultEval)
			.returningAll()
			.executeTakeFirstOrThrow();

		return result;
	}

	async createQuestion(
		evalId: number,
		overrides: Partial<{
			text: string;
			type: "multiple_choice" | "short_answer";
			options: string[];
			correctOption: number;
			num: number;
		}> = {},
	) {
		const uniqueId = getUniqueId();
		const questionType = overrides.type || "multiple_choice";
		const question = {
			evalId,
			text: overrides.text || `Test question ${uniqueId}`,
			type: questionType,
			options:
				questionType === "multiple_choice"
					? overrides.options || ["A", "B", "C", "D"]
					: null,
			correctOption:
				questionType === "multiple_choice" ? overrides.correctOption || 0 : null,
			num: overrides.num || 1,
		};
		const result = await sql`
			INSERT INTO questions (eval_id, text, type, options, correct_option, num)
			VALUES (${question.evalId}, ${question.text}, ${question.type}, ${question.options ? JSON.stringify(question.options) : null}::jsonb, ${question.correctOption}, ${question.num})
			RETURNING *
		`.execute(this.db);
		return result.rows[0] as {
			id: number;
			evalId: number;
			text: string;
			num: number;
			type: "multiple_choice" | "short_answer";
			options: string[] | null;
			correctOption: number | null;
		};
	}

	async createFlashcard(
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

		const result = await this.db
			.insertInto("flashcards")
			.values(defaultFlashcard)
			.returningAll()
			.executeTakeFirstOrThrow();

		return result;
	}

	async createSession(
		userOrUserId: string | { id: string },
		overrides: Partial<{
			id: string;
			token: string;
			expiresAt: Date;
			ipAddress: string;
			userAgent: string;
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
		`.execute(this.db);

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

	async createChapterAssessment(
		chapterId: number,
		userId: string,
		overrides: Partial<{
			answer: string;
			score: number;
		}> = {},
	) {
		const uniqueId = getUniqueId();
		const defaultAssessment = {
			chapterId,
			userId,
			answer: overrides.answer ?? `Test chapter assessment answer ${uniqueId}`,
			score: overrides.score ?? 75,
			createdAt: new Date(),
		};

		const result = await this.db
			.insertInto("chapterAssessments")
			.values(defaultAssessment)
			.returningAll()
			.executeTakeFirstOrThrow();

		return result;
	}

	async createAnswer(
		questionId: number,
		userId: string,
		overrides: Partial<{
			score: number | null;
			feedback: string | null;
			answerText: string;
			selectedOption: number | null;
			isCorrect: boolean | null;
			isComplete: boolean;
		}> = {},
	) {
		const defaultAnswer = {
			questionId,
			userId,
			score: overrides.score ?? null,
			answerText: overrides.answerText ?? null,
			feedback: overrides.feedback ?? null,
			isCorrect: overrides.isCorrect ?? null,
			selectedOption: overrides.selectedOption ?? null,
			isComplete: overrides.isComplete ?? true,
		};

		const result = await this.db
			.insertInto("answers")
			.values(defaultAnswer)
			.returningAll()
			.executeTakeFirstOrThrow();

		return result;
	}

	async createSubscription(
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

		const result = await this.db
			.insertInto("subscriptions")
			.values(defaultSubscription)
			.returningAll()
			.executeTakeFirstOrThrow();

		return result;
	}

	async createTitlePurchase(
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

		const result = await this.db
			.insertInto("titlePurchases")
			.values(defaultPurchase)
			.returningAll()
			.executeTakeFirstOrThrow();

		return result;
	}

	async createAnalyticsEvent(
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

		const result = await this.db
			.insertInto("analyticsEvents")
			.values(defaultEvent)
			.returningAll()
			.executeTakeFirstOrThrow();

		return result;
	}
}

// For backward compatibility, export a default instance using testDb
export const helpers = new TestHelpers(testDb);

// Export legacy function names that delegate to the default instance
export const createTestUser = helpers.createUser.bind(helpers);
export const createTestTitle = helpers.createTitle.bind(helpers);
export const createTestChapter = helpers.createChapter.bind(helpers);
export const createTestLearningObjective =
	helpers.createLearningObjective.bind(helpers);
export const createTestEvaluation = helpers.createEvaluation.bind(helpers);
export const createTestQuestion = helpers.createQuestion.bind(helpers);
export const createTestFlashcard = helpers.createFlashcard.bind(helpers);
export const createTestSession = helpers.createSession.bind(helpers);
export const createTestChapterAssessment =
	helpers.createChapterAssessment.bind(helpers);
export const createTestAnswer = helpers.createAnswer.bind(helpers);
export const createTestSubscription = helpers.createSubscription.bind(helpers);
export const createTestTitlePurchase =
	helpers.createTitlePurchase.bind(helpers);
export const createTestAnalyticsEvent =
	helpers.createAnalyticsEvent.bind(helpers);
