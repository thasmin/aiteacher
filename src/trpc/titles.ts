import { TRPCError } from "@trpc/server";
import * as z from "zod/v4";
import { getSession } from "../lib/auth";
import db from "../lib/db/db";
import { getStripeClient, getTitleCheckoutUrl } from "../lib/stripe";
import { authedProcedure } from "./common";
import { createTRPCRouter, publicProcedure } from "./init";

async function getAllTitles() {
	return db
		.selectFrom("titles")
		.select(["id", "name", "slug", "color"])
		.orderBy("ord")
		.execute();
}

async function getTitle(slug: string) {
	return db
		.selectFrom("titles")
		.select([
			"id",
			"slug",
			"name",
			"ord",
			"color",
			"tags",
			"price",
			"currency",
			"stripeProductId",
		])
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
		.leftJoin("latestEvaluations as e", (join) =>
			join.onRef("e.loId", "=", "lo.id").on("e.userId", "=", userId),
		)
		.where("t.slug", "=", titleSlug)
		.select(["lo.id", "lo.name", "lo.chapterId", "e.score"])
		.orderBy("lo.num")
		.execute();
	const [chapters, los] = await Promise.all([chaptersQuery, losQuery]);
	return chapters.map((c) => ({
		...c,
		los: los.filter((lo) => lo.chapterId === c.id),
	}));
}

async function getAssessmentsForAnonymous(
	titleSlug: string,
): ReturnType<typeof getAssessmentsForUser> {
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
		hasAccess: c.num === 1,
		los: los
			.filter((lo) => lo.chapterId === c.id)
			.map((lo) => ({ ...lo, score: null })),
	}));
}

interface LastActivity {
	activity: "assessment" | "lesson";
	score: number | null;
	chapterHasAccess: boolean;
	chapterName: string;
	chapterSlug: string;
	chapterId: number;
	loId?: number;
	knowledgeGap?: string;
}

async function getProgress(slug: string, userId: string) {
	const { titleId, titleName, titlePrice } = await db
		.selectFrom("titles")
		.where("slug", "=", slug)
		.select(["id as titleId", "name as titleName", "price as titlePrice"])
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
			"ca.answer",
			"ca.score",
			"ca.knowledgeGap",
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
		.orderBy((eb) => eb.fn.coalesce("e.gradedAt", "e.createdAt"), "desc")
		.limit(1)
		.select((eb) => [
			"e.id as evaluationId",
			"lo.id as loId",
			"lo.slug as loSlug",
			eb.fn.coalesce("e.gradedAt", "e.createdAt").as("lastActivity"),
			"c.id as chapterId",
			"c.slug as chapterSlug",
			"c.name as chapterName",
			"e.score",
			"ha.hasAccess",
		])
		.executeTakeFirst();

	function getLastActivity(
		assessment: typeof lastAssessment | undefined,
		evaluation: typeof lastEvaluation | undefined,
	): LastActivity | undefined {
		const activity =
			assessment && !evaluation
				? "assessment"
				: evaluation && !assessment
					? "evaluation"
					: assessment &&
							evaluation &&
							assessment.lastActivity > evaluation.lastActivity
						? "assessment"
						: "evaluation";
		if (activity === "assessment" && assessment) {
			return {
				activity: "assessment",
				score:
					assessment.answer !== "I don't have any knowledge about this topic."
						? assessment.score
						: null,
				chapterId: assessment.chapterId,
				chapterName: assessment.chapterName,
				chapterSlug: assessment.chapterSlug,
				chapterHasAccess: assessment.hasAccess,
				knowledgeGap: assessment.knowledgeGap ?? undefined,
			};
		}
		if (activity === "evaluation" && evaluation) {
			return {
				activity: "lesson",
				score: evaluation.score,
				chapterId: evaluation.chapterId,
				chapterName: evaluation.chapterName,
				chapterSlug: evaluation.chapterSlug,
				chapterHasAccess: evaluation.hasAccess,
				loId: evaluation.loId,
			};
		}
		return undefined;
	}
	const lastActivity = getLastActivity(lastAssessment, lastEvaluation);
	if (!lastActivity) {
		const chapter = await db
			.selectFrom("chapters")
			.where("titleId", "=", titleId)
			.select(["slug as chapterSlug", "name as chapterName"])
			.orderBy("num", "asc")
			.executeTakeFirst();
		if (chapter) return { status: "needs-assessment" as const, ...chapter };
		return { status: "no-chapter" as const };
	}
	const loId = lastActivity.loId;

	const lastChapterLOs = await db
		.selectFrom("learningObjectives as lo")
		.leftJoin("latestEvaluations as e", (join) =>
			join.onRef("e.loId", "=", "lo.id").on("e.userId", "=", userId),
		)
		.where("lo.chapterId", "=", lastActivity.chapterId)
		.select([
			"lo.id",
			"lo.name",
			"lo.slug",
			"e.score as score",
			"e.knowledgeGap",
		])
		.execute();
	const common = {
		lastActivity,
		titleId,
		titleName,
		titlePrice,
		lastChapterLOs,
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
		.where("lo.chapterId", "=", lastActivity.chapterId)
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
		.where("lo.chapterId", "=", lastActivity.chapterId)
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
		.where("c.id", "!=", lastActivity.chapterId)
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
	syncStripePrice: authedProcedure
		.input(z.object({ slug: z.string() }))
		.mutation(async ({ ctx: { session }, input: { slug } }) => {
			if (session.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });

			const title = await db
				.selectFrom("titles")
				.select(["id", "name", "stripeProductId", "price", "currency"])
				.where("slug", "=", slug)
				.executeTakeFirst();

			if (!title) throw new TRPCError({ code: "NOT_FOUND" });
			if (!title.stripeProductId)
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: "No Stripe product ID set for this title",
				});

			const stripe = getStripeClient();
			if (!stripe)
				throw new TRPCError({
					code: "INTERNAL_SERVER_ERROR",
					message: "Failed to initialize Stripe client",
				});

			const prices = await stripe.prices.list({
				product: title.stripeProductId,
				active: true,
				type: "one_time",
			});

			if (prices.data.length === 0)
				throw new TRPCError({
					code: "NOT_FOUND",
					message: "No active one-time price found for this Stripe product",
				});

			const price = prices.data[0];
			if (!price.unit_amount || !price.currency)
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: "Invalid price data from Stripe",
				});

			await db
				.updateTable("titles")
				.set({
					price: price.unit_amount,
					currency: price.currency,
				})
				.where("id", "=", title.id)
				.execute();

			return {
				success: true,
				oldPrice: title.price,
				newPrice: price.unit_amount,
				currency: price.currency,
			};
		}),
	updatePrice: authedProcedure
		.input(
			z.object({
				slug: z.string(),
				price: z.number().int().positive(),
				currency: z.string().length(3),
			}),
		)
		.mutation(
			async ({ ctx: { session }, input: { slug, price, currency } }) => {
				if (session.role !== "admin")
					throw new TRPCError({ code: "FORBIDDEN" });

				const title = await db
					.selectFrom("titles")
					.select(["id", "stripeProductId"])
					.where("slug", "=", slug)
					.executeTakeFirst();

				if (!title) throw new TRPCError({ code: "NOT_FOUND" });

				if (title.stripeProductId) {
					const stripe = getStripeClient();
					if (!stripe)
						throw new TRPCError({
							code: "INTERNAL_SERVER_ERROR",
							message: "Failed to initialize Stripe client",
						});

					try {
						const newPrice = await stripe.prices.create({
							product: title.stripeProductId,
							unit_amount: price,
							currency: currency.toLowerCase(),
							active: true,
						});

						await stripe.products.update(title.stripeProductId, {
							default_price: newPrice.id,
						});
					} catch (error) {
						throw new TRPCError({
							code: "INTERNAL_SERVER_ERROR",
							message: `Failed to update Stripe price: ${error instanceof Error ? error.message : "Unknown error"}`,
						});
					}
				}

				await db
					.updateTable("titles")
					.set({ price, currency })
					.where("id", "=", title.id)
					.execute();

				return { success: true };
			},
		),
	getCheckoutUrl: authedProcedure
		.input(z.object({ titleId: z.number() }))
		.mutation(async ({ ctx: { session }, input: { titleId } }) => {
			const url = await getTitleCheckoutUrl(session.userId, titleId);
			if (!url)
				throw new TRPCError({
					code: "INTERNAL_SERVER_ERROR",
					message: "Failed to create checkout session",
				});
			return { url };
		}),
});
