/**
 * Quiz Composition Logic
 *
 * Composes a quiz by combining:
 * - 5 questions from the current ALU (ordered by num)
 * - 2 gap recovery questions (from high-gap LOs in OTHER completed ALUs)
 * - 2 spaced repetition questions (from mastered LOs not answered recently in OTHER completed ALUs)
 */

import { sql } from "kysely";
import db from "../db/db";

export interface QuizQuestion {
	id: number;
	num: number;
	text: string;
	options: string[];
	correctOption: number;
	questionType: "alu" | "gap_recovery" | "spaced_repetition";
	sourceAluId: number;
}

export interface ComposeQuizInput {
	aluId: number;
	userId: string;
}

export interface ComposeQuizResult {
	questions: QuizQuestion[];
	aluQuestionCount: number;
	gapRecoveryCount: number;
	spacedRepetitionCount: number;
}

/**
 * Get the 5 questions for the current ALU
 */
export async function getAluQuestions(aluId: number): Promise<QuizQuestion[]> {
	const questions = await db
		.selectFrom("aluQuestions")
		.select(["id", "num", "text", "options", "correctOption"])
		.where("aluId", "=", aluId)
		.orderBy("num")
		.execute();

	return questions.map((q) => ({
		id: q.id,
		num: q.num,
		text: q.text,
		options: q.options as string[],
		correctOption: q.correctOption,
		questionType: "alu" as const,
		sourceAluId: aluId,
	}));
}

/**
 * Get gap recovery questions from LOs with high knowledge gaps (KGS > 0.5)
 * Only from OTHER completed ALUs
 */
export async function getGapRecoveryQuestions(
	userId: string,
	currentAluId: number,
	limit: number = 2,
): Promise<QuizQuestion[]> {
	const questions = await db
		.selectFrom("knowledgeGapScores as kgs")
		.innerJoin("aluLearningObjectives as alo", "kgs.loId", "alo.id")
		.innerJoin("questionLoWeights as qlw", "qlw.loId", "alo.id")
		.innerJoin("aluQuestions as q", "q.id", "qlw.questionId")
		.innerJoin("aluSessions as sess", (join) =>
			join
				.onRef("sess.aluId", "=", "alo.aluId")
				.on("sess.userId", "=", userId)
				.on("sess.completedAt", "is not", null),
		)
		.select([
			"q.id",
			"q.num",
			"q.text",
			"q.options",
			"q.correctOption",
			"alo.aluId as sourceAluId",
			"kgs.score",
		])
		.where("kgs.userId", "=", userId)
		.where("kgs.score", ">", 0.5)
		.where("alo.aluId", "!=", currentAluId)
		.orderBy("kgs.score", "desc")
		.limit(limit)
		.execute();

	return questions.map((q) => ({
		id: q.id,
		num: q.num,
		text: q.text,
		options: q.options as string[],
		correctOption: q.correctOption,
		questionType: "gap_recovery" as const,
		sourceAluId: q.sourceAluId,
	}));
}

/**
 * Get spaced repetition questions from mastered LOs (KGS < 0.3) not answered in 7+ days
 * Only from OTHER completed ALUs
 */
export async function getSpacedRepetitionQuestions(
	userId: string,
	currentAluId: number,
	limit: number = 2,
	staleDays: number = 7,
): Promise<QuizQuestion[]> {
	const questions = await db
		.selectFrom("knowledgeGapScores as kgs")
		.innerJoin("aluLearningObjectives as alo", "kgs.loId", "alo.id")
		.innerJoin("questionLoWeights as qlw", "qlw.loId", "alo.id")
		.innerJoin("aluQuestions as q", "q.id", "qlw.questionId")
		.innerJoin("aluSessions as sess", (join) =>
			join
				.onRef("sess.aluId", "=", "alo.aluId")
				.on("sess.userId", "=", userId)
				.on("sess.completedAt", "is not", null),
		)
		.select([
			"q.id",
			"q.num",
			"q.text",
			"q.options",
			"q.correctOption",
			"alo.aluId as sourceAluId",
			"kgs.lastAnsweredAt",
		])
		.where("kgs.userId", "=", userId)
		.where("kgs.score", "<", 0.3)
		.where(
			"kgs.lastAnsweredAt",
			"<",
			sql<Date>`NOW() - INTERVAL '${sql.raw(String(staleDays))} days'`,
		)
		.where("alo.aluId", "!=", currentAluId)
		.orderBy("kgs.lastAnsweredAt", "asc")
		.limit(limit)
		.execute();

	return questions.map((q) => ({
		id: q.id,
		num: q.num,
		text: q.text,
		options: q.options as string[],
		correctOption: q.correctOption,
		questionType: "spaced_repetition" as const,
		sourceAluId: q.sourceAluId,
	}));
}

/**
 * Compose a full quiz combining ALU questions with gap recovery and spaced repetition
 */
export async function composeQuiz(
	input: ComposeQuizInput,
): Promise<ComposeQuizResult> {
	const { aluId, userId } = input;

	// Get all question types in parallel
	const [aluQuestions, gapRecoveryQuestions, spacedRepQuestions] =
		await Promise.all([
			getAluQuestions(aluId),
			getGapRecoveryQuestions(userId, aluId, 2),
			getSpacedRepetitionQuestions(userId, aluId, 2),
		]);

	// Combine all questions
	const questions = [
		...aluQuestions,
		...gapRecoveryQuestions,
		...spacedRepQuestions,
	];

	return {
		questions,
		aluQuestionCount: aluQuestions.length,
		gapRecoveryCount: gapRecoveryQuestions.length,
		spacedRepetitionCount: spacedRepQuestions.length,
	};
}

/**
 * Check if a user has completed an ALU
 */
export async function hasCompletedAlu(
	userId: string,
	aluId: number,
): Promise<boolean> {
	const session = await db
		.selectFrom("aluSessions")
		.select("id")
		.where("userId", "=", userId)
		.where("aluId", "=", aluId)
		.where("completedAt", "is not", null)
		.executeTakeFirst();

	return session !== undefined;
}

/**
 * Get statistics about a user's knowledge gaps across all LOs
 */
export async function getKGSStats(userId: string): Promise<{
	totalLOs: number;
	masteredCount: number;
	gapCount: number;
	averageScore: number;
}> {
	const result = await db
		.selectFrom("knowledgeGapScores")
		.select([
			(eb) => eb.fn.countAll<number>().as("totalLos"),
			(eb) =>
				eb.fn
					.count<number>(sql`CASE WHEN score < 0.3 THEN 1 END`)
					.as("masteredCount"),
			(eb) =>
				eb.fn
					.count<number>(sql`CASE WHEN score > 0.5 THEN 1 END`)
					.as("gapCount"),
			(eb) => eb.fn.avg<number>("score").as("averageScore"),
		])
		.where("userId", "=", userId)
		.executeTakeFirst();

	return {
		totalLOs: Number(result?.totalLos ?? 0),
		masteredCount: Number(result?.masteredCount ?? 0),
		gapCount: Number(result?.gapCount ?? 0),
		averageScore: Number(result?.averageScore ?? 0),
	};
}
