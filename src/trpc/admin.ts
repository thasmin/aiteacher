import dayjs from "dayjs";
import { sql } from "kysely";
import * as z from "zod/v4";
import { log, notifyBugsnag } from "../../postgres/utils";
import db from "../lib/db/db";
import { toError } from "../lib/errors";
import { generateDiagram } from "../lib/openai/generateDiagram";
import operations from "../lib/openai/operations";
import { uploadPngImage } from "../lib/storage/s3";
import { adminProcedure } from "./common";
import { createTRPCRouter } from "./init";

interface ChapterWithLOs {
	id: number;
	name: string;
	num: number;
	los: {
		id: number;
		name: string;
		description: string;
		defaultQuestionCount: number;
	}[];
}

async function generateDefaultLessonAndQuestions(loId: number) {
	// Get learning objective and chapter info
	const loInfo = await db
		.selectFrom("learningObjectives as lo")
		.innerJoin("chapters as c", "lo.chapterId", "c.id")
		.innerJoin("titles as t", "c.titleId", "t.id")
		.where("lo.id", "=", loId)
		.select([
			"t.name as titleName",
			"c.name as chapterName",
			"lo.name as loName",
			"lo.description as loDescription",
		])
		.executeTakeFirstOrThrow();

	// Generate default content using AI
	const defaultContent = await operations.parse.defaultContent(
		{
			titleName: loInfo.titleName,
			chapterName: loInfo.chapterName,
			loName: loInfo.loName,
			loDescription: loInfo.loDescription,
		},
		{ model: "gpt-5.2", reasoning: { effort: "medium" } },
	);
	log(`got default content for LO ${loInfo.loName}`);

	// Process nodes: generate images for image nodes, combine into final markdown
	const processedNodes = await Promise.all(
		defaultContent.nodes.map(async (node) => {
			if (node.type === "image") {
				try {
					log(`generating diagram for description: ${node.description}`);
					// Generate image via OpenAI
					const imageData = await generateDiagram(node.description);
					// Upload to R2
					const imageUrl = await uploadPngImage(imageData);
					// Return markdown image reference
					return `![${node.altText}](${imageUrl})`;
				} catch (error) {
					// If image generation fails, fall back to text description
					notifyBugsnag("Failed to generate diagram:", toError(error));
					return `_[Diagram: ${node.description}]_`;
				}
			} else {
				return node.content;
			}
		}),
	);

	// Combine nodes into final lesson markdown
	const finalLesson = processedNodes.join("\n\n");

	return {
		finalLesson,
		questions: defaultContent.multipleChoiceQuestions,
	};
}

export const adminRouter = createTRPCRouter({
	loadAllUsers: adminProcedure.query(async () => {
		const users = await db
			.selectFrom("users")
			.leftJoin(
				"userEventSummaries",
				"users.id",
				"userEventSummaries.userId",
			)
			.select([
				"users.id",
				"users.name",
				"users.email",
				"users.role",
				"userEventSummaries.summary",
				"userEventSummaries.funnelStage",
				"userEventSummaries.engagementLevel",
				"userEventSummaries.lastEventAt",
			])
			.orderBy("users.name")
			.execute();

		// Get latest event timestamps for each user to detect new events
		const latestEvents = await db
			.selectFrom("analyticsEvents")
			.select(["userId"])
			.select((eb) => eb.fn.max("createdAt").as("latestEventAt"))
			.groupBy("userId")
			.execute();

		const latestEventMap = new Map(
			latestEvents.map((e) => [e.userId, e.latestEventAt]),
		);

		return users.map((user) => {
			const latestEventAt = latestEventMap.get(user.id);
			const hasNewEvents =
				latestEventAt &&
				user.lastEventAt &&
				new Date(latestEventAt) > new Date(user.lastEventAt);

			return {
				id: user.id,
				name: user.name,
				email: user.email,
				role: user.role,
				summary: user.summary,
				funnelStage: user.funnelStage,
				engagementLevel: user.engagementLevel,
				hasNewEvents: hasNewEvents ?? false,
			};
		});
	}),

	cleanAnonymousUsers: adminProcedure.mutation(async () => {
		const userIds = await db
			.selectFrom("users")
			.select(["id"])
			.where("isAnonymous", "=", true)
			.where("createdAt", "<", dayjs().subtract(3, "days").toDate())
			.where((eb) =>
				eb.not(
					eb.exists(
						eb
							.selectFrom("evaluations")
							.whereRef("evaluations.userId", "=", "users.id"),
					),
				),
			)
			.execute()
			.then((users) => users.map((u) => u.id));
		await db.transaction().execute(async (trx) => {
			await trx.deleteFrom("sessions").where("userId", "in", userIds).execute();
			await trx.deleteFrom("users").where("id", "in", userIds).execute();
		});
	}),

	updateUserRole: adminProcedure
		.input(z.object({ userId: z.string(), role: z.enum(["student", "admin"]) }))
		.mutation(async ({ input: { userId, role } }) => {
			await db
				.updateTable("users")
				.set({ role })
				.where("id", "=", userId)
				.execute();
			return { success: true };
		}),

	loadChaptersWithLOs: adminProcedure
		.input(z.object({ titleId: z.number() }))
		.query(async ({ input: { titleId } }) => {
			const chapters = await db
				.selectFrom("chapters as c")
				.leftJoin("learningObjectives as lo", "lo.chapterId", "c.id")
				.leftJoin("questions as q", (join) =>
					join.onRef("q.loId", "=", "lo.id"),
				)
				.select([
					"c.id as chapterId",
					"c.name as chapterName",
					"c.num as chapterNum",
					"lo.id as loId",
					"lo.name as loName",
					"lo.description as loDescription",
				])
				.select((eb) => eb.fn.count("q.id").as("defaultQuestionCount"))
				.where("c.titleId", "=", titleId)
				.where((eb) =>
					eb.or([eb("lo.id", "is", null), eb("lo.deleted", "=", false)]),
				)
				.groupBy([
					"c.id",
					"c.name",
					"c.num",
					"lo.id",
					"lo.name",
					"lo.description",
				])
				.orderBy("c.num")
				.orderBy("lo.id")
				.execute();
			return chapters.reduce((acc, c) => {
				if (!acc.find((a) => a.id === c.chapterId)) {
					acc.push({
						id: c.chapterId,
						name: c.chapterName,
						num: c.chapterNum,
						los: [],
					});
				}
				if (c.loId) {
					const chapter = acc.find((a) => a.id === c.chapterId);
					chapter?.los.push({
						id: c.loId,
						name: c.loName ?? "",
						description: c.loDescription ?? "",
						defaultQuestionCount: Number(c.defaultQuestionCount) || 0,
					});
				}
				return acc;
			}, [] as ChapterWithLOs[]);
		}),

	generateDefaultContent: adminProcedure
		.input(z.object({ loId: z.number() }))
		.mutation(async ({ input: { loId } }) => {
			// Generate lesson and questions
			const { finalLesson, questions } =
				await generateDefaultLessonAndQuestions(loId);

			// Update learning objective with default lesson
			await db
				.updateTable("learningObjectives")
				.set({ defaultLesson: finalLesson })
				.where("id", "=", loId)
				.execute();

			// Insert default questions in a single batch operation
			if (questions.length > 0) {
				await db
					.insertInto("questions")
					.values(
						questions.map((question) => ({
							loId,
							evalId: null,
							text: question.text,
							type: "multiple_choice" as const,
							options: sql`(${JSON.stringify(question.options)})::jsonb`,
							correctOption: question.correctOption,
						})),
					)
					.execute();
			}

			return { success: true };
		}),

	regenerateDefaultContent: adminProcedure
		.input(z.object({ loId: z.number() }))
		.mutation(async ({ input: { loId } }) => {
			// Generate lesson and questions
			const { finalLesson, questions } =
				await generateDefaultLessonAndQuestions(loId);

			// Replace old content with new content in a transaction
			await db.transaction().execute(async (trx) => {
				// Delete old default questions
				await trx
					.deleteFrom("questions")
					.where("loId", "=", loId)
					.where("evalId", "is", null)
					.execute();

				// Update learning objective with new default lesson
				await trx
					.updateTable("learningObjectives")
					.set({ defaultLesson: finalLesson })
					.where("id", "=", loId)
					.execute();

				// Insert new default questions in a single batch operation
				if (questions.length > 0) {
					await trx
						.insertInto("questions")
						.values(
							questions.map((question) => ({
								loId,
								evalId: null,
								text: question.text,
								type: "multiple_choice" as const,
								options: sql`(${JSON.stringify(question.options)})::jsonb`,
								correctOption: question.correctOption,
							})),
						)
						.execute();
				}
			});

			return { success: true };
		}),

	getDefaultContent: adminProcedure
		.input(z.object({ loId: z.number() }))
		.query(async ({ input: { loId } }) => {
			// Get default lesson
			const loInfo = await db
				.selectFrom("learningObjectives")
				.where("id", "=", loId)
				.select(["name", "defaultLesson"])
				.executeTakeFirstOrThrow();

			// Get default questions
			const questions = await db
				.selectFrom("questions")
				.where("loId", "=", loId)
				.select(["id", "text", "type", "options", "correctOption"])
				.orderBy("id")
				.execute();

			return {
				loName: loInfo.name,
				defaultLesson: loInfo.defaultLesson,
				questions,
			};
		}),

	loadUserAnalytics: adminProcedure
		.input(z.object({ userId: z.string() }))
		.query(async ({ input: { userId } }) => {
			const events = await db
				.selectFrom("analyticsEvents")
				.select(["id", "eventType", "metadata", "processed", "createdAt"])
				.where("userId", "=", userId)
				.orderBy("createdAt", "desc")
				.execute();

			return events;
		}),

	createChapter0: adminProcedure
		.input(z.object({ titleId: z.number() }))
		.mutation(async ({ input: { titleId } }) => {
			// Check if Chapter 0 already exists
			const existing = await db
				.selectFrom("chapters")
				.where("titleId", "=", titleId)
				.where("num", "=", 0)
				.select("id")
				.executeTakeFirst();

			if (existing) {
				throw new Error("Chapter 0 already exists for this title");
			}

			// Create Chapter 0 and its learning objective
			await db.transaction().execute(async (trx) => {
				const chapter = await trx
					.insertInto("chapters")
					.values({
						titleId,
						num: 0,
						name: "Getting Started",
						slug: "getting-started",
						description:
							"Learn how Knowledge Gap Guide works with a hands-on example.",
					})
					.returning("id")
					.executeTakeFirstOrThrow();

				await trx
					.insertInto("learningObjectives")
					.values({
						chapterId: chapter.id,
						slug: "how-it-works",
						num: 1,
						name: "How Knowledge Gap Guide Works",
						description:
							"Understand how AI-powered learning identifies and addresses your knowledge gaps.",
						defaultLesson: "",
					})
					.execute();
			});

			return { success: true };
		}),

	generateChapter0Content: adminProcedure
		.input(z.object({ titleSlug: z.string() }))
		.mutation(async ({ input: { titleSlug } }) => {
			// Find Chapter 0 and its learning objective for this title
			const chapter0Info = await db
				.selectFrom("chapters as c")
				.innerJoin("titles as t", "c.titleId", "t.id")
				.innerJoin("learningObjectives as lo", "lo.chapterId", "c.id")
				.where("t.slug", "=", titleSlug)
				.where("c.num", "=", 0)
				.select(["t.name as titleName", "lo.id as loId"])
				.executeTakeFirstOrThrow();

			// Generate Chapter 0 content using AI
			const content = await operations.parse.chapter0Content({
				titleName: chapter0Info.titleName,
			});

			// Update learning objective with generated lesson and insert questions
			await db.transaction().execute(async (trx) => {
				// Delete any existing default questions for this LO
				await trx
					.deleteFrom("questions")
					.where("loId", "=", chapter0Info.loId)
					.where("evalId", "is", null)
					.execute();

				// Update learning objective with new lesson
				await trx
					.updateTable("learningObjectives")
					.set({ defaultLesson: content.lesson })
					.where("id", "=", chapter0Info.loId)
					.execute();

				// Insert new default questions
				if (content.multipleChoiceQuestions.length > 0) {
					await trx
						.insertInto("questions")
						.values(
							content.multipleChoiceQuestions.map((question, index) => ({
								loId: chapter0Info.loId,
								evalId: null,
								text: question.text,
								num: index + 1,
								type: "multiple_choice" as const,
								options: sql`(${JSON.stringify(question.options)})::jsonb`,
								correctOption: question.correctOption,
							})),
						)
						.execute();
				}
			});

			return { success: true, loId: chapter0Info.loId };
		}),
});
