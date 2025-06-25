import { TRPCError } from "@trpc/server";
import z from "zod";
import { getSession } from "../lib/auth";
import db from "../lib/db/db";
import { authedProcedure } from "./common";
import { createTRPCRouter, publicProcedure } from "./init";

async function getAllTitles() {
	return db
		.selectFrom("titles")
		.select(["id", "name"])
		.orderBy("name")
		.execute();
}

async function getTitle(slug: string) {
	return db
		.selectFrom("titles")
		.select(["id", "name", "color"])
		.where("slug", "=", slug)
		.executeTakeFirst();
}

interface TitleWithChapters {
	id: number;
	slug: string;
	name: string;
	color: string;
	tags: string[];
	chapters: { id: number; name: string; num: number }[];
	purchaseStatus?: {
		purchased: boolean;
		subscription: boolean;
		price?: number;
		currency?: string;
	};
}

async function listWithChapters() {
	const chapters = await db
		.selectFrom("titles as t")
		.innerJoin("chapters as c", "t.id", "c.titleId")
		.select([
			"t.id",
			"t.slug",
			"t.name",
			"t.color",
			"t.tags",
			"c.id as chapterId",
			"c.name as chapterName",
			"c.num as chapterNum",
		])
		.orderBy("t.ord")
		.orderBy("c.num")
		.execute();
	return chapters.reduce<TitleWithChapters[]>((acc, c) => {
		const chapter = {
			id: c.chapterId,
			name: c.chapterName,
			num: c.chapterNum,
		};
		const title = acc.find((title) => title.id === c.id);
		if (!title) {
			acc.push({
				id: c.id,
				slug: c.slug,
				name: c.name,
				color: c.color,
				tags: c.tags,
				chapters: [chapter],
			});
		} else {
			title.chapters.push(chapter);
		}
		return acc;
	}, []);
}

async function getAssessmentsForAnonymous(titleSlug: string) {
	const chaptersQuery = db
		.selectFrom("chapters as c")
		.innerJoin("titles as t", "c.titleId", "t.id")
		.select([
			"c.id",
			"c.slug",
			"c.name",
			"c.num",
			"c.description",
			"t.slug as titleSlug",
		])
		.where("t.slug", "=", titleSlug)
		.orderBy("c.num")
		.execute();
	const losQuery = db
		.selectFrom("learningObjectives as lo")
		.innerJoin("chapters as c", "lo.chapterId", "c.id")
		.innerJoin("titles as t", "c.titleId", "t.id")
		.where("t.slug", "=", titleSlug)
		.select(["lo.id", "lo.name", "lo.chapterId"])
		.orderBy("lo.num")
		.execute();
	const [chapters, los] = await Promise.all([chaptersQuery, losQuery]);
	return chapters.map((c) => ({
		...c,
		score: null,
		tookAssessment: false,
		hasAccess: false,
		los: los
			.filter((lo) => lo.chapterId === c.id)
			.map((lo) => ({ ...lo, hasEvaluation: false })),
	}));
}

async function getAssessmentsForUser(titleSlug: string, userId: string) {
	const chaptersQuery = db
		.selectFrom("chapters as c")
		.innerJoin("titles as t", "c.titleId", "t.id")
		.innerJoin("hasAccess as acc", (join) =>
			join.onRef("c.id", "=", "acc.chapterId").on("acc.userId", "=", userId),
		)
		.leftJoin("chapterScores as cs", (join) =>
			join.onRef("c.id", "=", "cs.chapterId").on("cs.userId", "=", userId),
		)
		.leftJoin("chapterAssessments as ca", (join) =>
			join.onRef("c.id", "=", "ca.chapterId").on("ca.userId", "=", userId),
		)
		.select((eb) => [
			"c.id",
			"c.slug",
			"c.name",
			"c.num",
			"c.description",
			"t.slug as titleSlug",
			"cs.score",
			eb("ca.id", "is not", null).as("tookAssessment"),
			"hasAccess",
		])
		.where("t.slug", "=", titleSlug)
		.orderBy("c.num")
		.execute();
	const losQuery = db
		.selectFrom("learningObjectives as lo")
		.innerJoin("chapters as c", "lo.chapterId", "c.id")
		.innerJoin("titles as t", "c.titleId", "t.id")
		.where("t.slug", "=", titleSlug)
		.select(({ exists, selectFrom }) => [
			"lo.id",
			"lo.name",
			"lo.chapterId",
			exists(
				selectFrom("evaluations as le")
					.whereRef("le.loId", "=", "lo.id")
					.where("le.userId", "=", userId)
					.where("le.score", "is not", null)
					.select("id"),
			).as("hasGradedEvaluation"),
		])
		.orderBy("lo.num")
		.execute();
	const [chapters, los] = await Promise.all([chaptersQuery, losQuery]);
	return chapters.map((c) => ({
		...c,
		los: los
			.filter((lo) => lo.chapterId === c.id)
			.map((lo) => ({ ...lo, hasGradedEvaluation: !!lo.hasGradedEvaluation })),
	}));
}

export async function getProgress(slug: string, userId: string) {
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
			eb.onRef("ha.chapterId", "=", "c.id").on("ha.userId", "=", userId),
		)
		.where("c.titleId", "=", titleId)
		.where("ca.userId", "=", userId)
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
			eb.onRef("ha.chapterId", "=", "c.id").on("ha.userId", "=", userId),
		)
		.where("c.titleId", "=", titleId)
		.where("e.userId", "=", userId)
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
	let lastChapterId: number | undefined;
	let loId: number | undefined;
	if (lastAssessment && !lastEvaluation) {
		lastActivity = "assessment";
		lastScore = lastAssessment.score;
		lastChapterId = lastAssessment.chapterId;
		lastChapterName = lastAssessment.chapterName;
		lastChapterSlug = lastAssessment.chapterSlug;
		lastChapterHasAccess = lastAssessment.hasAccess;
	}
	if (!lastAssessment && lastEvaluation) {
		lastActivity = "evaluation";
		lastScore = lastEvaluation.score;
		lastChapterId = lastEvaluation.chapterId;
		lastChapterName = lastEvaluation.chapterName;
		lastChapterSlug = lastEvaluation.chapterSlug;
		lastChapterHasAccess = lastEvaluation.hasAccess;
		loId = lastEvaluation.loId;
	}
	if (lastAssessment && lastEvaluation) {
		if (lastAssessment.lastActivity > lastEvaluation.lastActivity) {
			lastActivity = "assessment";
			lastScore = lastAssessment.score;
			lastChapterId = lastAssessment.chapterId;
			lastChapterName = lastAssessment.chapterName;
			lastChapterSlug = lastEvaluation.chapterSlug;
			lastChapterHasAccess = lastAssessment.hasAccess;
		} else {
			lastActivity = "evaluation";
			lastScore = lastEvaluation.score;
			lastChapterId = lastEvaluation.chapterId;
			loId = lastEvaluation.loId;
			lastChapterName = lastEvaluation.chapterName;
			lastChapterSlug = lastEvaluation.chapterSlug;
			lastChapterHasAccess = lastEvaluation.hasAccess;
		}
	}
	if (
		lastChapterId === undefined ||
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
		if (chapter) return { status: "needs-assessment" as const, ...chapter };
		return { status: "no-chapter" as const };
	}

	const lastChapterLOs = await db
		.selectFrom("learningObjectives as lo")
		.leftJoin("latestEvaluations as e", (eb) =>
			eb.onRef("e.loId", "=", "lo.id").on("e.userId", "=", userId),
		)
		.where("lo.chapterId", "=", lastChapterId)
		.select(["lo.id", "lo.name", "lo.slug", "e.score as score"])
		.execute();
	const common = {
		lastActivity,
		lastScore,
		titleName,
		lastChapter: {
			id: lastChapterId,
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
			eb.onRef("e.loId", "=", "lo.id").on("e.userId", "=", userId),
		)
		.innerJoin("chapters as c", "c.id", "lo.chapterId")
		.innerJoin("hasAccess as ha", (eb) =>
			eb.onRef("ha.chapterId", "=", "c.id").on("ha.userId", "=", userId),
		)
		.where("lo.chapterId", "=", lastChapterId)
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
			status: "suggest-lo" as const,
			common,
			redo: true,
			sameChapter: true,
			...redoLO,
		};

	if (lowScoreLOs[0])
		return {
			status: "suggest-lo" as const,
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
			eb.onRef("ha.chapterId", "=", "c.id").on("ha.userId", "=", userId),
		)
		.where("lo.chapterId", "=", lastChapterId)
		.where("e.userId", "=", userId)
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
			status: "suggest-lo" as const,
			common,
			redo: false,
			sameChapter: false,
			...nextLO,
		};

	// find a chapter without an assessment
	const noAssessment = await db
		.selectFrom("chapters as c")
		.leftJoin("chapterAssessments as ca", (join) =>
			join.onRef("ca.chapterId", "=", "c.id").on("ca.userId", "=", userId),
		)
		.where("c.titleId", "=", titleId)
		.where("c.id", "!=", lastChapterId)
		.where("ca.id", "is", null)
		.orderBy("c.num", "asc")
		.select(["c.slug as chapterSlug", "c.name as chapterName"])
		.executeTakeFirst();
	if (noAssessment)
		return { status: "suggest-assessment" as const, common, ...noAssessment };

	return { status: "all-done" as const, common };
}

export const titlesRouter = createTRPCRouter({
	list: publicProcedure.query(getAllTitles),
	listWithChapters: publicProcedure.query(listWithChapters),
	bySlug: publicProcedure
		.input(z.object({ slug: z.string() }))
		.query(async ({ input: { slug } }) => {
			const title = getTitle(slug);
			if (!title) throw new TRPCError({ code: "NOT_FOUND" });
			return title;
		}),
	assessments: publicProcedure
		.input(z.object({ slug: z.string() }))
		.query(async ({ input: { slug } }) => {
			const session = await getSession();
			if (!session) return getAssessmentsForAnonymous(slug);
			return getAssessmentsForUser(slug, session.userId);
		}),
	progress: authedProcedure
		.input(z.object({ slug: z.string() }))
		.query(async ({ ctx: { session }, input: { slug } }) =>
			getProgress(slug, session.userId),
		),
});
