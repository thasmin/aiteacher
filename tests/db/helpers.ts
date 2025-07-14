import { sql } from "kysely";
import { testDb } from "./test-db";

export async function createTestUser(
	overrides: Partial<{
		id: string;
		email: string;
		name: string;
		role: string;
		stripeCustomerId: string;
	}> = {},
) {
	const now = new Date();
	const uniqueId = `${Date.now()}-${Math.random().toString(36).substr(2, 9)}-${process.hrtime.bigint()}`;
	const defaultUser = {
		id: `test-user-${uniqueId}`,
		email: `test-${uniqueId}@example.com`,
		name: "Test User",
		role: "student",
		stripeCustomerId: `cus_test_${uniqueId}`,
		emailVerified: true,
		isAnonymous: false,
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
	}> = {},
) {
	const uniqueId = `${Date.now()}-${Math.random().toString(36).substr(2, 9)}-${process.hrtime.bigint()}`;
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
		question: string;
	}> = {},
) {
	const uniqueId = `${Date.now()}-${Math.random().toString(36).substr(2, 9)}-${process.hrtime.bigint()}`;
	const defaultChapter = {
		titleId,
		name: `Test Chapter ${uniqueId}`,
		slug: `test-chapter-${uniqueId}`,
		description: "Test chapter description",
		num: 1,
		question: "What is this chapter about?",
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
	}> = {},
) {
	const uniqueId = `${Date.now()}-${Math.random().toString(36).substr(2, 9)}-${process.hrtime.bigint()}`;
	const defaultLO = {
		chapterId,
		name: `Test LO ${uniqueId}`,
		slug: `test-lo-${uniqueId}`,
		description: "Test learning objective description",
		num: 1,
		deleted: false,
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
		score: number;
		gradedAt: Date;
	}> = {},
) {
	const defaultEval = {
		userId,
		loId,
		lesson: "Test lesson content",
		score: 85,
		gradedAt: new Date(),
		...overrides,
	};

	const result = await testDb
		.insertInto("evaluations")
		.values(defaultEval)
		.returningAll()
		.executeTakeFirstOrThrow();

	return result;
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
	const uniqueId = `${Date.now()}-${Math.random().toString(36).substr(2, 9)}-${process.hrtime.bigint()}`;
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
