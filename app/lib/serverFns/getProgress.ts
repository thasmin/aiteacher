import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getSession } from "../auth";
import db from "../db/db";

const loadProgress = createServerFn({ method: "GET" })
	.validator(z.object({ slug: z.string() }))
	.handler(async ({ data: { slug } }) => {
		const session = await getSession();
		if (!session) return { status: "no-session" };

		const { titleId, titleName } = await db
			.selectFrom("titles")
			.where("slug", "=", slug)
			.select(["id as titleId", "name as titleName"])
			.executeTakeFirstOrThrow();

		// last activity is either chapter assessment or evaluation
		const lastAssessment = await db
			.selectFrom("chapterAssessments as ca")
			.innerJoin("chapters as c", "c.id", "ca.chapterId")
			.innerJoin("hasAccess as ha", (eb) =>
				eb
					.onRef("ha.chapterId", "=", "c.id")
					.on("ha.userId", "=", session.userId),
			)
			.where("c.titleId", "=", titleId)
			.where("ca.userId", "=", session.userId)
			.orderBy("createdAt", "desc")
			.limit(1)
			.select([
				"ca.id as assessmentId",
				"ca.createdAt as lastActivity",
				"c.id as chapterId",
				"c.name as chapterName",
				"c.slug as chapterSlug",
				"ca.score",
				"ha.hasAccess",
			])
			.executeTakeFirst();
		const lastEvaluation = await db
			.selectFrom("latestEvaluations as e")
			.innerJoin("learningObjectives as lo", "lo.id", "e.loId")
			.innerJoin("chapters as c", "c.id", "lo.chapterId")
			.innerJoin("hasAccess as ha", (eb) =>
				eb
					.onRef("ha.chapterId", "=", "c.id")
					.on("ha.userId", "=", session.userId),
			)
			.where("c.titleId", "=", titleId)
			.where("e.userId", "=", session.userId)
			.where("e.score", "is not", null)
			.orderBy("createdAt", "desc")
			.limit(1)
			.select([
				"e.id as evaluationId",
				"lo.id as loId",
				"lo.slug as loSlug",
				"e.createdAt as lastActivity",
				"c.id as chapterId",
				"c.slug as chapterSlug",
				"c.name as chapterName",
				"e.score",
				"ha.hasAccess",
			])
			.executeTakeFirst();

		let lastActivity: "assessment" | "evaluation" | undefined;
		let lastScore: number | null = null;
		let lastChapterHasAccess = false;
		let lastChapterName: string | undefined;
		let lastChapterSlug: string | undefined;
		let chapterId: number | undefined;
		let loId: number | undefined;
		if (lastAssessment && !lastEvaluation) {
			lastActivity = "assessment";
			lastScore = lastAssessment.score;
			chapterId = lastAssessment.chapterId;
			lastChapterName = lastAssessment.chapterName;
			lastChapterSlug = lastAssessment.chapterSlug;
			lastChapterHasAccess = lastAssessment.hasAccess;
		}
		if (!lastAssessment && lastEvaluation) {
			lastActivity = "evaluation";
			lastScore = lastEvaluation.score;
			chapterId = lastEvaluation.chapterId;
			lastChapterName = lastEvaluation.chapterName;
			lastChapterSlug = lastEvaluation.chapterSlug;
			lastChapterHasAccess = lastEvaluation.hasAccess;
			loId = lastEvaluation.loId;
		}
		if (lastAssessment && lastEvaluation) {
			if (lastAssessment.lastActivity > lastEvaluation.lastActivity) {
				lastActivity = "assessment";
				lastScore = lastAssessment.score;
				chapterId = lastAssessment.chapterId;
				lastChapterName = lastAssessment.chapterName;
				lastChapterSlug = lastEvaluation.chapterSlug;
				lastChapterHasAccess = lastAssessment.hasAccess;
			} else {
				lastActivity = "evaluation";
				lastScore = lastEvaluation.score;
				chapterId = lastEvaluation.chapterId;
				loId = lastEvaluation.loId;
				lastChapterName = lastEvaluation.chapterName;
				lastChapterSlug = lastEvaluation.chapterSlug;
				lastChapterHasAccess = lastEvaluation.hasAccess;
			}
		}
		if (
			chapterId === undefined ||
			!lastActivity ||
			!lastScore ||
			!lastChapterName ||
			!lastChapterSlug
		) {
			const chapter = await db
				.selectFrom("chapters")
				.where("titleId", "=", titleId)
				.select(["slug as chapterSlug", "name as chapterName"])
				.orderBy("num", "asc")
				.executeTakeFirst();
			if (chapter) return { status: "needs-assessment", ...chapter };
			return { status: "no-chapter" };
		}

		const lastChapterLOs = await db
			.selectFrom("learningObjectives as lo")
			.leftJoin("latestEvaluations as e", (eb) =>
				eb.onRef("e.loId", "=", "lo.id").on("e.userId", "=", session.userId),
			)
			.where("lo.chapterId", "=", chapterId)
			.select(["lo.id", "lo.name", "lo.slug", "e.score as score"])
			.execute();
		const common = {
			lastActivity,
			lastScore,
			titleName,
			lastChapter: {
				id: chapterId,
				name: lastChapterName,
				slug: lastChapterSlug,
				hasAccess: lastChapterHasAccess,
				los: lastChapterLOs,
			},
		};

		// find lo inside same chapter that has low score
		const lowScoreLOs = await db
			.selectFrom("learningObjectives as lo")
			.leftJoin("latestEvaluations as e", (eb) =>
				eb.onRef("e.loId", "=", "lo.id").on("e.userId", "=", session.userId),
			)
			.innerJoin("chapters as c", "c.id", "lo.chapterId")
			.innerJoin("hasAccess as ha", (eb) =>
				eb
					.onRef("ha.chapterId", "=", "c.id")
					.on("ha.userId", "=", session.userId),
			)
			.where("lo.chapterId", "=", chapterId)
			.where((eb) => eb.or([eb("e.score", "<", 90), eb("e.score", "is", null)]))
			.orderBy((eb) => eb.fn.coalesce("e.score", eb.lit(0)), "asc")
			.select([
				"lo.id as loId",
				"lo.name as loName",
				"lo.slug as loSlug",
				"e.score as prevScore",
				"c.id as chapterId",
				"c.name as chapterName",
				"c.slug as chapterSlug",
				"ha.hasAccess",
			])
			.execute();
		const redoLO = lowScoreLOs.find((lo) => lo.loId === loId);
		if (redoLO)
			return {
				status: "suggest-lo",
				common,
				redo: true,
				sameChapter: true,
				...redoLO,
			};

		if (lowScoreLOs[0])
			return {
				status: "suggest-lo",
				common,
				redo: false,
				sameChapter: true,
				...lowScoreLOs[0],
			};

		// find another chapter with a low lo
		const nextLO = await db
			.selectFrom("learningObjectives as lo")
			.innerJoin("latestEvaluations as e", "e.loId", "lo.id")
			.innerJoin("chapters as c", "c.id", "lo.chapterId")
			.innerJoin("hasAccess as ha", (eb) =>
				eb
					.onRef("ha.chapterId", "=", "c.id")
					.on("ha.userId", "=", session.userId),
			)
			.where("lo.chapterId", "=", chapterId)
			.where("e.userId", "=", session.userId)
			.where("e.score", "<", 90)
			.where("c.titleId", "=", titleId)
			.orderBy("c.num", "asc")
			.orderBy("e.score", "asc")
			.select([
				"lo.id as loId",
				"lo.name as loName",
				"lo.slug as loSlug",
				"e.score as prevScore",
				"c.id as chapterId",
				"c.name as chapterName",
				"c.slug as chapterSlug",
				"ha.hasAccess",
			])
			.executeTakeFirst();
		if (nextLO)
			return {
				status: "suggest-lo",
				common,
				redo: false,
				sameChapter: false,
				...nextLO,
			};

		// find a chapter without an assessment
		const noAssessment = await db
			.selectFrom("chapters as c")
			.leftJoin("chapterAssessments as ca", (join) =>
				join
					.onRef("ca.chapterId", "=", "c.id")
					.on("ca.userId", "=", session.userId),
			)
			.where("c.titleId", "=", titleId)
			.where("c.id", "!=", chapterId)
			.where("ca.id", "is", null)
			.orderBy("c.num", "asc")
			.select(["c.slug as chapterSlug", "c.name as chapterName"])
			.executeTakeFirst();
		if (noAssessment)
			return { status: "suggest-assessment", common, ...noAssessment };

		return { status: "all-done", common };
	});

export default loadProgress;
