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

/**
 * Process scenario nodes (text + images) into final markdown.
 * Generates images for image nodes and combines everything into a single markdown string.
 */
async function processScenarioNodes(
	nodes: Array<
		| { type: "text"; content: string }
		| { type: "image"; description: string; altText: string }
	>,
): Promise<string> {
	const processedNodes = await Promise.all(
		nodes.map(async (node) => {
			if (node.type === "image") {
				try {
					log(`generating diagram for ALU scenario: ${node.description}`);
					// Generate image via OpenAI
					const imageData = await generateDiagram(node.description);
					// Upload to R2
					const imageUrl = await uploadPngImage(imageData);
					// Return markdown image reference
					return `![${node.altText}](${imageUrl})`;
				} catch (error) {
					// If image generation fails, fall back to text description
					notifyBugsnag(
						"Failed to generate ALU scenario diagram:",
						toError(error),
					);
					return `_[Diagram: ${node.description}]_`;
				}
			} else {
				return node.content;
			}
		}),
	);

	return processedNodes.join("\n\n");
}

export const adminRouter = createTRPCRouter({
	loadAllUsers: adminProcedure.query(async () => {
		return db
			.selectFrom("users")
			.select(["id", "name", "email", "role"])
			.orderBy("name")
			.execute();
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

	// ALU System Admin Endpoints

	// Generate zones for a title (also creates ALU shells)
	generateZones: adminProcedure
		.input(z.object({ titleId: z.number() }))
		.mutation(async ({ input: { titleId } }) => {
			const title = await db
				.selectFrom("titles")
				.select(["id", "name", "contentModel"])
				.where("id", "=", titleId)
				.executeTakeFirstOrThrow();

			// Generate zones using LLM (includes ALU shells)
			const result = await operations.parse.zones(
				{ titleName: title.name },
				{ model: "gpt-5.2", reasoning: { effort: "medium" } },
			);

			// Insert zones and ALU shells
			const insertedZones = await db.transaction().execute(async (trx) => {
				// Update title to ALU content model if not already
				if (title.contentModel !== "alu") {
					await trx
						.updateTable("titles")
						.set({ contentModel: "alu" })
						.where("id", "=", titleId)
						.execute();
				}

				const zones: Array<{
					id: number;
					name: string;
					aluCount: number;
				}> = [];
				for (let i = 0; i < result.zones.length; i++) {
					const zone = result.zones[i];
					const insertedZone = await trx
						.insertInto("zones")
						.values({
							titleId,
							num: i + 1,
							name: zone.name,
							slug: zone.name.toLowerCase().replace(/\s+/g, "-"),
							description: zone.description,
							suggestedAluCount: zone.alus.length,
						})
						.returning(["id", "name", "suggestedAluCount"])
						.executeTakeFirstOrThrow();

					// Create ALU shells for this zone
					for (let j = 0; j < zone.alus.length; j++) {
						const aluShell = zone.alus[j];
						await trx
							.insertInto("alus")
							.values({
								zoneId: insertedZone.id,
								num: j + 1,
								name: aluShell.name,
								slug: aluShell.name.toLowerCase().replace(/\s+/g, "-"),
								scenario: null, // Shell - no scenario yet
								coreConcepts: sql`${JSON.stringify(aluShell.coreConcepts)}::jsonb`,
								keyLearningPoints: sql`'[]'::jsonb`, // Will be generated with content
							})
							.execute();
					}

					zones.push({
						id: insertedZone.id,
						name: insertedZone.name,
						aluCount: zone.alus.length,
					});
				}
				return zones;
			});

			return { success: true, zones: insertedZones };
		}),

	// Generate content for an ALU shell (or create new ALU if no shell exists)
	generateAlu: adminProcedure
		.input(z.object({ aluId: z.number() }))
		.mutation(async ({ input: { aluId } }) => {
			// Get ALU shell and zone/title info
			const aluShell = await db
				.selectFrom("alus as a")
				.innerJoin("zones as z", "a.zoneId", "z.id")
				.innerJoin("titles as t", "z.titleId", "t.id")
				.select([
					"a.id",
					"a.name as aluName",
					"a.scenario",
					"a.coreConcepts",
					"z.name as zoneName",
					"z.description as zoneDescription",
					"t.name as titleName",
				])
				.where("a.id", "=", aluId)
				.executeTakeFirstOrThrow();

			// Check if already has content
			if (aluShell.scenario) {
				throw new Error("ALU already has content generated");
			}

			// Format core concepts for the prompt
			const coreConcepts = aluShell.coreConcepts as string[];
			const coreConceptsFormatted = coreConcepts
				.map((c, i) => `${i + 1}. ${c}`)
				.join("\n");

			// Generate ALU scenario and LOs using shell's core concepts
			const scenarioResult = await operations.parse.aluScenario(
				{
					titleName: aluShell.titleName,
					zoneName: aluShell.zoneName,
					zoneDescription: aluShell.zoneDescription,
					aluName: aluShell.aluName,
					coreConcepts: coreConceptsFormatted,
				},
				{ model: "gpt-5.2", reasoning: { effort: "medium" } },
			);

			// Process scenario nodes (text + images) into final markdown
			const scenario = await processScenarioNodes(scenarioResult.scenarioNodes);

			// Update ALU and insert LOs
			const result = await db.transaction().execute(async (trx) => {
				// Update ALU with generated content
				await trx
					.updateTable("alus")
					.set({
						scenario,
						keyLearningPoints: sql`${JSON.stringify(scenarioResult.keyLearningPoints)}::jsonb`,
					})
					.where("id", "=", aluId)
					.execute();

				// Insert LOs
				const los: Array<{
					id: number;
					num: number;
					name: string;
					successCriteria: string[];
				}> = [];
				for (let i = 0; i < scenarioResult.learningObjectives.length; i++) {
					const lo = scenarioResult.learningObjectives[i];
					const inserted = await trx
						.insertInto("aluLearningObjectives")
						.values({
							aluId,
							num: i + 1,
							name: lo.name,
							description: lo.description,
							successCriteria: lo.successCriteria,
						})
						.returning(["id", "num", "name"])
						.executeTakeFirstOrThrow();
					los.push({ ...inserted, successCriteria: lo.successCriteria });
				}

				return { los };
			});

			// Generate questions
			const losFormatted = result.los
				.map((lo) => {
					const criteriaList = lo.successCriteria
						.map((c) => `   - ${c}`)
						.join("\n");
					return `${lo.num}. ${lo.name}\n   Success Criteria:\n${criteriaList}`;
				})
				.join("\n\n");

			const keyLearningPointsFormatted = scenarioResult.keyLearningPoints
				.map((p, i) => `${i + 1}. ${p}`)
				.join("\n");

			const questionsResult = await operations.parse.aluQuestions(
				{
					titleName: aluShell.titleName,
					zoneName: aluShell.zoneName,
					aluName: aluShell.aluName,
					scenario,
					coreConcepts: coreConceptsFormatted,
					keyLearningPoints: keyLearningPointsFormatted,
					losFormatted,
				},
				{ model: "gpt-5.2", reasoning: { effort: "medium" } },
			);

			// Insert questions and weights
			await db.transaction().execute(async (trx) => {
				for (const question of questionsResult.questions) {
					const insertedQuestion = await trx
						.insertInto("aluQuestions")
						.values({
							aluId,
							num: question.num,
							text: question.text,
							options: sql`${JSON.stringify(question.options)}::jsonb`,
							correctOption: question.correctOption,
							hint: question.hint,
						})
						.returning("id")
						.executeTakeFirstOrThrow();

					// Insert LO weights
					for (const loWeight of question.loWeights) {
						const loId = result.los.find((lo) => lo.num === loWeight.loNum)?.id;
						if (loId) {
							await trx
								.insertInto("questionLoWeights")
								.values({
									questionId: insertedQuestion.id,
									loId,
									weight: loWeight.weight,
								})
								.execute();
						}
					}
				}
			});

			return {
				success: true,
				aluId,
				loCount: result.los.length,
				questionCount: questionsResult.questions.length,
			};
		}),

	// List zones for admin management
	listZones: adminProcedure
		.input(z.object({ titleId: z.number() }))
		.query(async ({ input: { titleId } }) => {
			const zones = await db
				.selectFrom("zones as z")
				.leftJoin("alus as a", "a.zoneId", "z.id")
				.select([
					"z.id",
					"z.num",
					"z.name",
					"z.slug",
					"z.description",
					"z.suggestedAluCount",
					(eb) => eb.fn.count<number>("a.id").as("aluCount"),
					(eb) =>
						eb.fn
							.count<number>(
								eb
									.case()
									.when("a.scenario", "is not", null)
									.then(eb.ref("a.id"))
									.else(null)
									.end(),
							)
							.as("completeAluCount"),
				])
				.where("z.titleId", "=", titleId)
				.groupBy([
					"z.id",
					"z.num",
					"z.name",
					"z.slug",
					"z.description",
					"z.suggestedAluCount",
				])
				.orderBy("z.num")
				.execute();

			return zones.map((z) => ({
				...z,
				aluCount: Number(z.aluCount),
				completeAluCount: Number(z.completeAluCount),
				shellCount: Number(z.aluCount) - Number(z.completeAluCount),
			}));
		}),

	// List ALUs for a zone
	listAlus: adminProcedure
		.input(z.object({ zoneSlug: z.string() }))
		.query(async ({ input: { zoneSlug } }) => {
			// Get zone info first
			const zone = await db
				.selectFrom("zones as z")
				.innerJoin("titles as t", "z.titleId", "t.id")
				.select([
					"z.id",
					"z.num",
					"z.name",
					"z.slug",
					"z.description",
					"z.suggestedAluCount",
					"t.name as titleName",
					"t.slug as titleSlug",
				])
				.where("z.slug", "=", zoneSlug)
				.executeTakeFirst();

			if (!zone) {
				return { zone: null, alus: [] };
			}

			const alus = await db
				.selectFrom("alus as a")
				.leftJoin("aluQuestions as q", "q.aluId", "a.id")
				.leftJoin("aluLearningObjectives as lo", "lo.aluId", "a.id")
				.select([
					"a.id",
					"a.num",
					"a.name",
					"a.slug",
					"a.scenario",
					"a.coreConcepts",
					(eb) => eb.fn.count<number>("q.id").distinct().as("questionCount"),
					(eb) => eb.fn.count<number>("lo.id").distinct().as("loCount"),
				])
				.where("a.zoneId", "=", zone.id)
				.groupBy([
					"a.id",
					"a.num",
					"a.name",
					"a.slug",
					"a.scenario",
					"a.coreConcepts",
				])
				.orderBy("a.num")
				.execute();

			return {
				zone: {
					id: zone.id,
					num: zone.num,
					name: zone.name,
					slug: zone.slug,
					description: zone.description,
					suggestedAluCount: zone.suggestedAluCount,
					titleName: zone.titleName,
					titleSlug: zone.titleSlug,
				},
				alus: alus.map((a) => ({
					id: a.id,
					num: a.num,
					name: a.name,
					slug: a.slug,
					isShell: a.scenario === null,
					coreConcepts: a.coreConcepts as string[],
					questionCount: Number(a.questionCount),
					loCount: Number(a.loCount),
				})),
			};
		}),

	// Generate content for all ALU shells in a zone
	generateAllAlus: adminProcedure
		.input(z.object({ zoneSlug: z.string() }))
		.mutation(async ({ input: { zoneSlug } }) => {
			// Get zone info
			const zone = await db
				.selectFrom("zones as z")
				.innerJoin("titles as t", "z.titleId", "t.id")
				.select(["z.id", "z.name", "z.description", "t.name as titleName"])
				.where("z.slug", "=", zoneSlug)
				.executeTakeFirstOrThrow();

			// Get all ALU shells (those without scenarios)
			const shells = await db
				.selectFrom("alus")
				.select(["id", "name", "coreConcepts"])
				.where("zoneId", "=", zone.id)
				.where("scenario", "is", null)
				.orderBy("num")
				.execute();

			if (shells.length === 0) {
				return { success: true, aluCount: 0, alus: [] };
			}

			const generatedAlus: Array<{ id: number; name: string }> = [];

			// Generate content for each shell sequentially
			for (const shell of shells) {
				const coreConcepts = shell.coreConcepts as string[];
				const coreConceptsFormatted = coreConcepts
					.map((c, i) => `${i + 1}. ${c}`)
					.join("\n");

				// Generate scenario with LOs using shell's core concepts
				const scenarioResult = await operations.parse.aluScenario(
					{
						titleName: zone.titleName,
						zoneName: zone.name,
						zoneDescription: zone.description,
						aluName: shell.name,
						coreConcepts: coreConceptsFormatted,
					},
					{ model: "gpt-5.2", reasoning: { effort: "medium" } },
				);

				// Process scenario nodes (text + images) into final markdown
				const scenario = await processScenarioNodes(
					scenarioResult.scenarioNodes,
				);

				// Update ALU and insert LOs in transaction
				const result = await db.transaction().execute(async (trx) => {
					// Update ALU with generated content
					await trx
						.updateTable("alus")
						.set({
							scenario,
							keyLearningPoints: sql`${JSON.stringify(scenarioResult.keyLearningPoints)}::jsonb`,
						})
						.where("id", "=", shell.id)
						.execute();

					// Insert LOs with success criteria
					const los: Array<{
						id: number;
						num: number;
						name: string;
						successCriteria: string[];
					}> = [];
					for (let i = 0; i < scenarioResult.learningObjectives.length; i++) {
						const lo = scenarioResult.learningObjectives[i];
						const inserted = await trx
							.insertInto("aluLearningObjectives")
							.values({
								aluId: shell.id,
								num: i + 1,
								name: lo.name,
								description: lo.description,
								successCriteria: lo.successCriteria,
							})
							.returning(["id", "num", "name"])
							.executeTakeFirstOrThrow();
						los.push({ ...inserted, successCriteria: lo.successCriteria });
					}

					return { los };
				});

				// Generate questions
				const losFormatted = result.los
					.map((lo) => {
						const criteriaList = lo.successCriteria
							.map((c) => `   - ${c}`)
							.join("\n");
						return `${lo.num}. ${lo.name}\n   Success Criteria:\n${criteriaList}`;
					})
					.join("\n\n");

				const keyLearningPointsFormatted = scenarioResult.keyLearningPoints
					.map((p, i) => `${i + 1}. ${p}`)
					.join("\n");

				const questionsResult = await operations.parse.aluQuestions(
					{
						titleName: zone.titleName,
						zoneName: zone.name,
						aluName: shell.name,
						scenario,
						coreConcepts: coreConceptsFormatted,
						keyLearningPoints: keyLearningPointsFormatted,
						losFormatted,
					},
					{ model: "gpt-5.2", reasoning: { effort: "medium" } },
				);

				// Insert questions and weights
				await db.transaction().execute(async (trx) => {
					for (let i = 0; i < questionsResult.questions.length; i++) {
						const q = questionsResult.questions[i];
						const question = await trx
							.insertInto("aluQuestions")
							.values({
								aluId: shell.id,
								num: i + 1,
								text: q.text,
								options: sql`${JSON.stringify(q.options)}::jsonb`,
								correctOption: q.correctOption,
								hint: q.hint,
							})
							.returning("id")
							.executeTakeFirstOrThrow();

						// Insert LO weights
						for (const weight of q.loWeights) {
							const lo = result.los.find((l) => l.num === weight.loNum);
							if (lo) {
								await trx
									.insertInto("questionLoWeights")
									.values({
										questionId: question.id,
										loId: lo.id,
										weight: weight.weight,
									})
									.execute();
							}
						}
					}
				});

				generatedAlus.push({ id: shell.id, name: shell.name });
			}

			return {
				success: true,
				aluCount: generatedAlus.length,
				alus: generatedAlus,
			};
		}),

	// Get ALU details for admin
	getAluDetails: adminProcedure
		.input(z.object({ aluId: z.number() }))
		.query(async ({ input: { aluId } }) => {
			const alu = await db
				.selectFrom("alus as a")
				.innerJoin("zones as z", "a.zoneId", "z.id")
				.innerJoin("titles as t", "z.titleId", "t.id")
				.select([
					"a.id",
					"a.num",
					"a.name",
					"a.scenario",
					"a.coreConcepts",
					"a.keyLearningPoints",
					"z.name as zoneName",
					"t.name as titleName",
				])
				.where("a.id", "=", aluId)
				.executeTakeFirstOrThrow();

			const los = await db
				.selectFrom("aluLearningObjectives")
				.select(["id", "num", "name", "description", "successCriteria"])
				.where("aluId", "=", aluId)
				.orderBy("num")
				.execute();

			const questions = await db
				.selectFrom("aluQuestions as q")
				.leftJoin("questionLoWeights as w", "w.questionId", "q.id")
				.select([
					"q.id",
					"q.num",
					"q.text",
					"q.options",
					"q.correctOption",
					"q.hint",
					"w.loId",
					"w.weight",
				])
				.where("q.aluId", "=", aluId)
				.orderBy("q.num")
				.execute();

			// Group weights by question
			const questionMap = new Map<
				number,
				{
					id: number;
					num: number;
					text: string;
					options: string[];
					correctOption: number;
					hint: string | null;
					loWeights: Array<{ loId: number; weight: number }>;
				}
			>();

			for (const q of questions) {
				if (!questionMap.has(q.id)) {
					questionMap.set(q.id, {
						id: q.id,
						num: q.num,
						text: q.text,
						options: q.options as string[],
						correctOption: q.correctOption,
						hint: q.hint,
						loWeights: [],
					});
				}
				if (q.loId && q.weight) {
					questionMap.get(q.id)?.loWeights.push({
						loId: q.loId,
						weight: Number(q.weight),
					});
				}
			}

			return {
				alu,
				learningObjectives: los,
				questions: Array.from(questionMap.values()),
			};
		}),
});
