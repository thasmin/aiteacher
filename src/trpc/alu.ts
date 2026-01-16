import { TRPCError } from "@trpc/server";
import { sql } from "kysely";
import * as z from "zod/v4";
import { checkZoneAccess } from "../lib/db/access";
import db from "../lib/db/db";
import { getAluFlashcards } from "../lib/db/flashcards";
import { calculateKGSForAnswer } from "../lib/kgs/calculateKGS";
import {
	type AluFeedbackUpdate,
	subscribeAluFeedbackUpdates,
} from "../lib/redis";
import {
	createAluFeedbackJob,
	createAluFlashcardsJob,
} from "../workers/jobTypes";
import { getBoss } from "../workers/pgBoss";
import { authedProcedure } from "./common";
import { createTRPCRouter } from "./init";

export const aluRouter = createTRPCRouter({
	// Get ALU content (scenario + questions for quiz)
	getQuiz: authedProcedure
		.input(
			z.object({
				titleSlug: z.string(),
				zoneSlug: z.string(),
				aluSlug: z.string(),
			}),
		)
		.query(async ({ ctx: { session }, input }) => {
			// Get ALU with zone and title info
			const alu = await db
				.selectFrom("alus as a")
				.innerJoin("zones as z", "a.zoneId", "z.id")
				.innerJoin("titles as t", "z.titleId", "t.id")
				.select([
					"a.id",
					"a.num",
					"a.name",
					"a.slug",
					"a.scenario",
					"z.id as zoneId",
					"z.num as zoneNum",
					"z.name as zoneName",
					"z.slug as zoneSlug",
					"t.id as titleId",
					"t.name as titleName",
					"t.slug as titleSlug",
					"t.price as titlePrice",
					"t.currency as titleCurrency",
				])
				.where("t.slug", "=", input.titleSlug)
				.where("z.slug", "=", input.zoneSlug)
				.where("a.slug", "=", input.aluSlug)
				.executeTakeFirst();

			if (!alu) {
				throw new TRPCError({ code: "NOT_FOUND", message: "ALU not found" });
			}

			// Check access to this zone
			const accessResult = await checkZoneAccess(
				session.userId,
				session.role,
				alu.titleId,
				alu.zoneNum,
			);

			if (!accessResult.hasAccess) {
				throw new TRPCError({
					code: "FORBIDDEN",
					message: "Purchase required to access this content",
					cause: {
						titleId: alu.titleId,
						titleName: alu.titleName,
						titleSlug: alu.titleSlug,
						price: alu.titlePrice,
						currency: alu.titleCurrency,
					},
				});
			}

			// Get or create session
			let aluSession = await db
				.selectFrom("aluSessions")
				.select(["id", "lessonViewedAt", "completedAt"])
				.where("aluId", "=", alu.id)
				.where("userId", "=", session.userId)
				.executeTakeFirst();

			if (!aluSession) {
				const inserted = await db
					.insertInto("aluSessions")
					.values({
						aluId: alu.id,
						userId: session.userId,
					})
					.returning(["id", "lessonViewedAt", "completedAt"])
					.executeTakeFirstOrThrow();
				aluSession = inserted;
			}

			// Get ALU's 5 questions
			const aluQuestions = await db
				.selectFrom("aluQuestions")
				.select(["id", "num", "text", "options", "correctOption", "hint"])
				.where("aluId", "=", alu.id)
				.orderBy("num")
				.execute();

			// Get gap recovery questions (from OTHER completed ALUs with high KGS)
			const gapRecoveryQuestions = await db
				.selectFrom("knowledgeGapScores as kgs")
				.innerJoin("aluLearningObjectives as alo", "kgs.loId", "alo.id")
				.innerJoin("questionLoWeights as qlw", "qlw.loId", "alo.id")
				.innerJoin("aluQuestions as q", "q.id", "qlw.questionId")
				.innerJoin("aluSessions as sess", (join) =>
					join
						.onRef("sess.aluId", "=", "alo.aluId")
						.on("sess.userId", "=", session.userId)
						.on("sess.completedAt", "is not", null),
				)
				.select([
					"q.id",
					"q.num",
					"q.text",
					"q.options",
					"q.correctOption",
					"q.hint",
					"alo.aluId as sourceAluId",
				])
				.where("kgs.userId", "=", session.userId)
				.where("kgs.score", ">", 0.5)
				.where("alo.aluId", "!=", alu.id)
				.orderBy("kgs.score", "desc")
				.limit(2)
				.execute();

			// Get spaced repetition questions (mastered LOs not answered recently)
			const spacedRepQuestions = await db
				.selectFrom("knowledgeGapScores as kgs")
				.innerJoin("aluLearningObjectives as alo", "kgs.loId", "alo.id")
				.innerJoin("questionLoWeights as qlw", "qlw.loId", "alo.id")
				.innerJoin("aluQuestions as q", "q.id", "qlw.questionId")
				.innerJoin("aluSessions as sess", (join) =>
					join
						.onRef("sess.aluId", "=", "alo.aluId")
						.on("sess.userId", "=", session.userId)
						.on("sess.completedAt", "is not", null),
				)
				.select([
					"q.id",
					"q.num",
					"q.text",
					"q.options",
					"q.correctOption",
					"q.hint",
					"alo.aluId as sourceAluId",
				])
				.where("kgs.userId", "=", session.userId)
				.where("kgs.score", "<", 0.3)
				.where("kgs.lastAnsweredAt", "<", sql<Date>`NOW() - INTERVAL '7 days'`)
				.where("alo.aluId", "!=", alu.id)
				.orderBy("kgs.lastAnsweredAt", "asc")
				.limit(2)
				.execute();

			// Get learning objectives for this ALU
			const learningObjectives = await db
				.selectFrom("aluLearningObjectives")
				.select(["id", "num", "name", "description"])
				.where("aluId", "=", alu.id)
				.orderBy("num")
				.execute();

			// Get KGS scores for this ALU's learning objectives
			const loIds = learningObjectives.map((lo) => lo.id);
			const kgsScores =
				loIds.length > 0
					? await db
							.selectFrom("knowledgeGapScores")
							.select(["loId", "score", "answerCount"])
							.where("userId", "=", session.userId)
							.where("loId", "in", loIds)
							.execute()
					: [];
			const kgsMap = new Map(
				kgsScores.map((k) => [
					k.loId,
					{ score: Number(k.score), answerCount: k.answerCount ?? 0 },
				]),
			);

			// Get existing answers for this session
			const existingAnswers = await db
				.selectFrom("aluAnswers")
				.select([
					"questionId",
					"selectedOption",
					"isCorrect",
					"confidence",
					"feedback",
					"hintUsed",
				])
				.where("sessionId", "=", aluSession.id)
				.execute();

			return {
				alu: {
					id: alu.id,
					num: alu.num,
					name: alu.name,
					scenario: alu.scenario,
				},
				zone: {
					id: alu.zoneId,
					name: alu.zoneName,
					slug: alu.zoneSlug,
				},
				title: {
					id: alu.titleId,
					name: alu.titleName,
					slug: alu.titleSlug,
				},
				session: {
					id: aluSession.id,
					lessonViewed: aluSession.lessonViewedAt !== null,
					isComplete: aluSession.completedAt !== null,
				},
				learningObjectives: learningObjectives.map((lo) => ({
					...lo,
					kgs: kgsMap.get(lo.id) ?? null,
				})),
				questions: {
					alu: aluQuestions.map((q) => ({
						...q,
						type: "alu" as const,
						sourceAluId: alu.id,
					})),
					gapRecovery: gapRecoveryQuestions.map((q) => ({
						id: q.id,
						num: q.num,
						text: q.text,
						options: q.options,
						correctOption: q.correctOption,
						hint: q.hint,
						type: "gap_recovery" as const,
						sourceAluId: q.sourceAluId,
					})),
					spacedRepetition: spacedRepQuestions.map((q) => ({
						id: q.id,
						num: q.num,
						text: q.text,
						options: q.options,
						correctOption: q.correctOption,
						hint: q.hint,
						type: "spaced_repetition" as const,
						sourceAluId: q.sourceAluId,
					})),
				},
				existingAnswers: existingAnswers.map((a) => ({
					questionId: a.questionId,
					selectedOption: a.selectedOption,
					isCorrect: a.isCorrect,
					confidence: a.confidence,
					feedback: a.feedback,
					hintUsed: a.hintUsed,
				})),
			};
		}),

	// Track lesson view
	markLessonViewed: authedProcedure
		.input(z.object({ sessionId: z.number() }))
		.mutation(async ({ ctx: { session }, input: { sessionId } }) => {
			const result = await db
				.updateTable("aluSessions")
				.set({ lessonViewedAt: new Date() })
				.where("id", "=", sessionId)
				.where("userId", "=", session.userId)
				.where("lessonViewedAt", "is", null)
				.returning("id")
				.executeTakeFirst();

			return { updated: result !== undefined };
		}),

	// Submit answer with confidence
	submitAnswer: authedProcedure
		.input(
			z.object({
				sessionId: z.number(),
				questionId: z.number(),
				selectedOption: z.number(),
				confidence: z.number().min(1).max(5),
				hintUsed: z.boolean().default(false),
			}),
		)
		.mutation(async ({ ctx: { session }, input }) => {
			// Verify session belongs to user
			const aluSession = await db
				.selectFrom("aluSessions")
				.select(["id", "aluId", "lessonViewedAt"])
				.where("id", "=", input.sessionId)
				.where("userId", "=", session.userId)
				.executeTakeFirstOrThrow();

			// Get question and check answer
			const question = await db
				.selectFrom("aluQuestions")
				.select(["id", "correctOption", "aluId"])
				.where("id", "=", input.questionId)
				.executeTakeFirstOrThrow();

			const isCorrect = input.selectedOption === question.correctOption;
			const lessonViewed = aluSession.lessonViewedAt !== null;

			// Insert answer
			const answer = await db
				.insertInto("aluAnswers")
				.values({
					sessionId: input.sessionId,
					questionId: input.questionId,
					selectedOption: input.selectedOption,
					isCorrect,
					confidence: input.confidence,
					hintUsed: input.hintUsed,
				})
				.returning("id")
				.executeTakeFirstOrThrow();

			// Get question's LO weights
			const loWeights = await db
				.selectFrom("questionLoWeights as qlw")
				.innerJoin("aluLearningObjectives as alo", "qlw.loId", "alo.id")
				.select(["qlw.loId", "qlw.weight"])
				.where("qlw.questionId", "=", input.questionId)
				.execute();

			// Get previous KGS for each LO (skip if no LO weights to avoid empty IN clause)
			const previousScores =
				loWeights.length > 0
					? await db
							.selectFrom("knowledgeGapScores")
							.select(["loId", "score"])
							.where("userId", "=", session.userId)
							.where(
								"loId",
								"in",
								loWeights.map((w) => w.loId),
							)
							.execute()
					: [];

			const previousScoreMap = new Map(
				previousScores.map((s) => [s.loId, Number(s.score)]),
			);

			// Calculate KGS for each affected LO
			const kgsResults = calculateKGSForAnswer(
				isCorrect,
				input.confidence,
				lessonViewed,
				input.hintUsed,
				loWeights.map((w) => ({
					loId: w.loId,
					weight: Number(w.weight),
					previousKGS: previousScoreMap.get(w.loId) ?? null,
				})),
			);

			// Update KGS and create audit log entries
			for (const { loId, result } of kgsResults) {
				const previousKGS = previousScoreMap.get(loId) ?? null;

				// Upsert KGS
				await db
					.insertInto("knowledgeGapScores")
					.values({
						userId: session.userId,
						loId,
						score: result.newKGS,
						lastAnsweredAt: new Date(),
						answerCount: 1,
					})
					.onConflict((oc) =>
						oc.columns(["userId", "loId"]).doUpdateSet({
							score: result.newKGS,
							lastAnsweredAt: new Date(),
							answerCount: sql`knowledge_gap_scores.answer_count + 1`,
							updatedAt: new Date(),
						}),
					)
					.execute();

				// Create audit log
				await db
					.insertInto("kgsAuditLog")
					.values({
						userId: session.userId,
						loId,
						answerId: answer.id,
						questionWeight: loWeights.find((w) => w.loId === loId)?.weight ?? 0,
						isCorrect,
						confidence: input.confidence,
						lessonViewed,
						hintUsed: input.hintUsed,
						rawScore: result.rawScore,
						weightedScore: result.weightedScore,
						previousKgs: previousKGS,
						newKgs: result.newKGS,
						calculationDetails: sql`${JSON.stringify(result.calculationDetails)}::jsonb`,
					})
					.execute();
			}

			// Queue feedback job
			const boss = await getBoss();
			const feedbackJob = createAluFeedbackJob({
				answerId: answer.id,
				userId: session.userId,
			});
			await boss.send({ name: "llm-queue", data: feedbackJob });

			return {
				answerId: answer.id,
				isCorrect,
				kgsUpdates: kgsResults.map(({ loId, result }) => ({
					loId,
					newKGS: result.newKGS,
					previousKGS: previousScoreMap.get(loId) ?? null,
				})),
			};
		}),

	// Subscribe to feedback updates for a session
	feedbackSubscription: authedProcedure
		.input(z.object({ sessionId: z.number() }))
		.subscription(async function* ({
			ctx: { session },
			input: { sessionId },
			signal,
		}) {
			// Verify session belongs to user
			const aluSession = await db
				.selectFrom("aluSessions")
				.select(["id", "userId"])
				.where("id", "=", sessionId)
				.executeTakeFirst();

			if (!aluSession || aluSession.userId !== session.userId) {
				throw new TRPCError({
					code: "FORBIDDEN",
					message: "You do not have access to this session",
				});
			}

			// Get existing answers and yield them first
			const existingAnswers = await db
				.selectFrom("aluAnswers")
				.select(["id", "questionId", "feedback", "isComplete"])
				.where("sessionId", "=", sessionId)
				.execute();

			// Queue feedback jobs for answers that don't have feedback yet
			const boss = await getBoss();
			for (const answer of existingAnswers) {
				yield {
					answerId: answer.id,
					questionId: answer.questionId,
					feedback: answer.feedback,
					isComplete: answer.isComplete ?? false,
				};

				// If answer doesn't have feedback, queue a job to generate it
				if (!answer.feedback && !answer.isComplete) {
					const feedbackJob = createAluFeedbackJob({
						answerId: answer.id,
						userId: session.userId,
					});
					await boss.send({ name: "llm-queue", data: feedbackJob });
				}
			}

			// Subscribe to Redis for updates - keep listening for new answers
			// since they can be submitted while on this page
			const queue = new Map<number, AluFeedbackUpdate>();
			const subscriber = await subscribeAluFeedbackUpdates(
				sessionId,
				(data) => {
					// Only process updates for this session
					if (data.sessionId !== sessionId) return;
					queue.set(data.questionId, data);
				},
			);

			try {
				while (!signal?.aborted) {
					for (const data of queue.values()) {
						yield {
							answerId: data.answerId,
							questionId: data.questionId,
							feedback: data.feedback,
							isComplete: data.isComplete,
						};
					}
					queue.clear();
					await new Promise((resolve) => setTimeout(resolve, 50));
				}
			} finally {
				subscriber?.close();
			}
		}),

	// Complete ALU session
	completeSession: authedProcedure
		.input(z.object({ sessionId: z.number() }))
		.mutation(async ({ ctx: { session }, input: { sessionId } }) => {
			// Get aluId before updating
			const aluSession = await db
				.selectFrom("aluSessions")
				.select(["id", "aluId"])
				.where("id", "=", sessionId)
				.where("userId", "=", session.userId)
				.where("completedAt", "is", null)
				.executeTakeFirst();

			if (!aluSession) {
				return { completed: false };
			}

			await db
				.updateTable("aluSessions")
				.set({ completedAt: new Date() })
				.where("id", "=", sessionId)
				.execute();

			// Queue flashcard generation job
			const boss = await getBoss();
			const flashcardsJob = createAluFlashcardsJob({
				aluId: aluSession.aluId,
				userId: session.userId,
			});
			await boss.send({ name: "llm-queue", data: flashcardsJob });

			return { completed: true };
		}),

	// Get KGS audit trail for student transparency
	getKGSHistory: authedProcedure
		.input(z.object({ loId: z.number() }))
		.query(async ({ ctx: { session }, input: { loId } }) => {
			const history = await db
				.selectFrom("kgsAuditLog as log")
				.innerJoin("aluAnswers as ans", "log.answerId", "ans.id")
				.innerJoin("aluQuestions as q", "ans.questionId", "q.id")
				.select([
					"log.id",
					"log.isCorrect",
					"log.confidence",
					"log.lessonViewed",
					"log.rawScore",
					"log.weightedScore",
					"log.previousKgs",
					"log.newKgs",
					"log.questionWeight",
					"log.createdAt",
					"q.text as questionText",
				])
				.where("log.userId", "=", session.userId)
				.where("log.loId", "=", loId)
				.orderBy("log.createdAt", "desc")
				.limit(50)
				.execute();

			// Get current KGS
			const currentKGS = await db
				.selectFrom("knowledgeGapScores")
				.select(["score", "answerCount", "lastAnsweredAt"])
				.where("userId", "=", session.userId)
				.where("loId", "=", loId)
				.executeTakeFirst();

			// Get LO info
			const lo = await db
				.selectFrom("aluLearningObjectives")
				.select(["name", "description"])
				.where("id", "=", loId)
				.executeTakeFirst();

			return {
				learningObjective: lo,
				currentScore: currentKGS
					? {
							score: Number(currentKGS.score),
							answerCount: currentKGS.answerCount,
							lastAnsweredAt: currentKGS.lastAnsweredAt,
						}
					: null,
				history: history.map((h) => ({
					id: h.id,
					questionText: h.questionText,
					isCorrect: h.isCorrect,
					confidence: h.confidence,
					lessonViewed: h.lessonViewed,
					rawScore: Number(h.rawScore),
					weightedScore: Number(h.weightedScore),
					questionWeight: Number(h.questionWeight),
					previousKGS: h.previousKgs ? Number(h.previousKgs) : null,
					newKGS: Number(h.newKgs),
					createdAt: h.createdAt,
				})),
			};
		}),

	// Get overall progress with KGS breakdown
	getProgress: authedProcedure
		.input(z.object({ titleSlug: z.string() }))
		.query(async ({ ctx: { session }, input: { titleSlug } }) => {
			const title = await db
				.selectFrom("titles")
				.select(["id", "name", "slug", "price", "currency"])
				.where("slug", "=", titleSlug)
				.where("contentModel", "=", "alu")
				.executeTakeFirst();

			if (!title) {
				throw new TRPCError({
					code: "NOT_FOUND",
					message: "ALU-based title not found",
				});
			}

			// Check if user has purchased this title
			const hasTitleAccess =
				session.role === "admin" ||
				!!(await db
					.selectFrom("titlePurchases")
					.select("id")
					.where("userId", "=", session.userId)
					.where("titleId", "=", title.id)
					.where("status", "=", "complete")
					.executeTakeFirst());

			// Get zones with ALU completion counts
			const zones = await db
				.selectFrom("zones as z")
				.leftJoin("alus as a", "a.zoneId", "z.id")
				.leftJoin("aluSessions as s", (join) =>
					join
						.onRef("s.aluId", "=", "a.id")
						.on("s.userId", "=", session.userId)
						.on("s.completedAt", "is not", null),
				)
				.select([
					"z.id",
					"z.num",
					"z.name",
					"z.slug",
					(eb) => eb.fn.count<number>("a.id").distinct().as("totalAlus"),
					(eb) => eb.fn.count<number>("s.id").as("completedAlus"),
				])
				.where("z.titleId", "=", title.id)
				.groupBy(["z.id", "z.num", "z.name", "z.slug"])
				.orderBy("z.num")
				.execute();

			// Get mastered LOs count
			const masteredCount = await db
				.selectFrom("knowledgeGapScores as kgs")
				.innerJoin("aluLearningObjectives as alo", "kgs.loId", "alo.id")
				.innerJoin("alus as a", "alo.aluId", "a.id")
				.innerJoin("zones as z", "a.zoneId", "z.id")
				.select((eb) => eb.fn.count<number>("kgs.id").as("count"))
				.where("z.titleId", "=", title.id)
				.where("kgs.userId", "=", session.userId)
				.where("kgs.score", "<", 0.3)
				.executeTakeFirstOrThrow();

			// Get gap count (LOs with score > 0.7)
			const gapCount = await db
				.selectFrom("knowledgeGapScores as kgs")
				.innerJoin("aluLearningObjectives as alo", "kgs.loId", "alo.id")
				.innerJoin("alus as a", "alo.aluId", "a.id")
				.innerJoin("zones as z", "a.zoneId", "z.id")
				.select((eb) => eb.fn.count<number>("kgs.id").as("count"))
				.where("z.titleId", "=", title.id)
				.where("kgs.userId", "=", session.userId)
				.where("kgs.score", ">=", 0.7)
				.executeTakeFirstOrThrow();

			// Get all LO scores for this title (for zone-level detail views)
			const loScores = await db
				.selectFrom("knowledgeGapScores as kgs")
				.innerJoin("aluLearningObjectives as alo", "kgs.loId", "alo.id")
				.innerJoin("alus as a", "alo.aluId", "a.id")
				.innerJoin("zones as z", "a.zoneId", "z.id")
				.select([
					"alo.id as loId",
					"alo.name as loName",
					"a.id as aluId",
					"a.name as aluName",
					"z.id as zoneId",
					"z.name as zoneName",
					"kgs.score",
					"kgs.answerCount",
				])
				.where("z.titleId", "=", title.id)
				.where("kgs.userId", "=", session.userId)
				.orderBy("z.num")
				.orderBy("a.num")
				.orderBy("alo.num")
				.execute();

			return {
				title: {
					id: title.id,
					name: title.name,
					slug: title.slug,
					price: title.price,
					currency: title.currency,
				},
				hasTitleAccess,
				zones: zones.map((z) => ({
					id: z.id,
					num: z.num,
					name: z.name,
					slug: z.slug,
					totalAlus: Number(z.totalAlus),
					completedAlus: Number(z.completedAlus),
					isComplete:
						Number(z.totalAlus) > 0 &&
						Number(z.completedAlus) === Number(z.totalAlus),
					// Zone 1 is always free, zones 2+ require purchase
					isLocked: z.num > 1 && !hasTitleAccess,
				})),
				kgsStats: {
					masteredCount: Number(masteredCount.count),
					gapCount: Number(gapCount.count),
				},
				loScores: loScores.map((lo) => ({
					loId: lo.loId,
					loName: lo.loName,
					aluId: lo.aluId,
					aluName: lo.aluName,
					zoneId: lo.zoneId,
					zoneName: lo.zoneName,
					score: Number(lo.score),
					answerCount: Number(lo.answerCount),
				})),
			};
		}),

	// Get next ALU in sequence
	nextAlu: authedProcedure
		.input(
			z.object({
				titleSlug: z.string(),
				zoneSlug: z.string(),
				currentAluSlug: z.string(),
			}),
		)
		.query(async ({ input }) => {
			const currentAlu = await db
				.selectFrom("alus as a")
				.innerJoin("zones as z", "a.zoneId", "z.id")
				.innerJoin("titles as t", "z.titleId", "t.id")
				.select([
					"a.num",
					"z.id as zoneId",
					"z.num as zoneNum",
					"t.id as titleId",
				])
				.where("t.slug", "=", input.titleSlug)
				.where("z.slug", "=", input.zoneSlug)
				.where("a.slug", "=", input.currentAluSlug)
				.executeTakeFirst();

			if (!currentAlu) return null;

			// Try next ALU in same zone
			const nextInZone = await db
				.selectFrom("alus as a")
				.innerJoin("zones as z", "a.zoneId", "z.id")
				.select([
					"a.slug as aluSlug",
					"a.name as aluName",
					"z.slug as zoneSlug",
				])
				.where("a.zoneId", "=", currentAlu.zoneId)
				.where("a.num", ">", currentAlu.num)
				.orderBy("a.num")
				.limit(1)
				.executeTakeFirst();

			if (nextInZone) {
				return {
					type: "same-zone" as const,
					zoneSlug: nextInZone.zoneSlug,
					aluSlug: nextInZone.aluSlug,
					aluName: nextInZone.aluName,
				};
			}

			// Try first ALU in next zone
			const nextZone = await db
				.selectFrom("zones as z")
				.innerJoin("alus as a", "a.zoneId", "z.id")
				.select([
					"z.slug as zoneSlug",
					"z.name as zoneName",
					"a.slug as aluSlug",
					"a.name as aluName",
				])
				.where("z.titleId", "=", currentAlu.titleId)
				.where("z.num", ">", currentAlu.zoneNum)
				.orderBy("z.num")
				.orderBy("a.num")
				.limit(1)
				.executeTakeFirst();

			if (nextZone) {
				return {
					type: "next-zone" as const,
					zoneSlug: nextZone.zoneSlug,
					zoneName: nextZone.zoneName,
					aluSlug: nextZone.aluSlug,
					aluName: nextZone.aluName,
				};
			}

			return { type: "complete" as const };
		}),

	// Get flashcards for a completed ALU
	getFlashcards: authedProcedure
		.input(
			z.object({
				titleSlug: z.string(),
				zoneSlug: z.string(),
				aluSlug: z.string(),
			}),
		)
		.query(async ({ ctx: { session }, input }) => {
			// Get ALU with zone and title info
			const alu = await db
				.selectFrom("alus as a")
				.innerJoin("zones as z", "a.zoneId", "z.id")
				.innerJoin("titles as t", "z.titleId", "t.id")
				.select([
					"a.id",
					"a.name",
					"z.name as zoneName",
					"z.slug as zoneSlug",
					"t.name as titleName",
					"t.slug as titleSlug",
				])
				.where("t.slug", "=", input.titleSlug)
				.where("z.slug", "=", input.zoneSlug)
				.where("a.slug", "=", input.aluSlug)
				.executeTakeFirst();

			if (!alu) {
				throw new TRPCError({ code: "NOT_FOUND", message: "ALU not found" });
			}

			// Check if user has completed this ALU
			const completedSession = await db
				.selectFrom("aluSessions")
				.select("id")
				.where("aluId", "=", alu.id)
				.where("userId", "=", session.userId)
				.where("completedAt", "is not", null)
				.executeTakeFirst();

			const isComplete = !!completedSession;

			// Get flashcards for this ALU (only if complete)
			const flashcards = isComplete
				? await getAluFlashcards(alu.id, session.userId)
				: [];

			// Check if there's a pending flashcard generation job
			let isGenerating = false;
			if (isComplete && flashcards.length === 0) {
				const pendingJob = await db
					.selectFrom("pgboss.job")
					.select("id")
					.where("name", "=", "llm-queue")
					.where("state", "in", ["created", "retry", "active"])
					.where(sql`data->>'query'`, "=", "aluFlashcards")
					.where(sql`(data->>'aluId')::int`, "=", alu.id)
					.where(sql`data->>'userId'`, "=", session.userId)
					.executeTakeFirst();
				isGenerating = !!pendingJob;
			}

			return {
				alu: {
					id: alu.id,
					name: alu.name,
				},
				zone: {
					name: alu.zoneName,
					slug: alu.zoneSlug,
				},
				title: {
					name: alu.titleName,
					slug: alu.titleSlug,
				},
				isComplete,
				isGenerating,
				flashcards: flashcards.map((f) => ({
					id: f.flashcardId,
					front: f.front,
					back: f.back,
					justification: f.justification,
				})),
			};
		}),

	// Trigger flashcard generation for a completed ALU
	generateFlashcards: authedProcedure
		.input(
			z.object({
				titleSlug: z.string(),
				zoneSlug: z.string(),
				aluSlug: z.string(),
			}),
		)
		.mutation(async ({ ctx: { session }, input }) => {
			// Get ALU
			const alu = await db
				.selectFrom("alus as a")
				.innerJoin("zones as z", "a.zoneId", "z.id")
				.innerJoin("titles as t", "z.titleId", "t.id")
				.select(["a.id"])
				.where("t.slug", "=", input.titleSlug)
				.where("z.slug", "=", input.zoneSlug)
				.where("a.slug", "=", input.aluSlug)
				.executeTakeFirst();

			if (!alu) {
				throw new TRPCError({ code: "NOT_FOUND", message: "ALU not found" });
			}

			// Check if user has completed this ALU
			const completedSession = await db
				.selectFrom("aluSessions")
				.select("id")
				.where("aluId", "=", alu.id)
				.where("userId", "=", session.userId)
				.where("completedAt", "is not", null)
				.executeTakeFirst();

			if (!completedSession) {
				throw new TRPCError({
					code: "PRECONDITION_FAILED",
					message: "ALU must be completed before generating flashcards",
				});
			}

			// Check if flashcards already exist
			const existingFlashcards = await getAluFlashcards(alu.id, session.userId);
			if (existingFlashcards.length > 0) {
				return { success: true, message: "Flashcards already exist" };
			}

			// Check if there's already a pending job
			const pendingJob = await db
				.selectFrom("pgboss.job")
				.select("id")
				.where("name", "=", "llm-queue")
				.where("state", "in", ["created", "retry", "active"])
				.where(sql`data->>'query'`, "=", "aluFlashcards")
				.where(sql`(data->>'aluId')::int`, "=", alu.id)
				.where(sql`data->>'userId'`, "=", session.userId)
				.executeTakeFirst();

			if (pendingJob) {
				return { success: true, message: "Generation already in progress" };
			}

			// Queue the flashcard generation job
			const boss = await getBoss();
			const flashcardsJob = createAluFlashcardsJob({
				aluId: alu.id,
				userId: session.userId,
			});
			await boss.send({ name: "llm-queue", data: flashcardsJob });

			return { success: true, message: "Flashcard generation started" };
		}),
});

export interface StreamedAluFeedback {
	answerId: number;
	questionId: number;
	feedback: string | null;
	isComplete: boolean;
}
