import { TRPCError } from "@trpc/server";
import * as z from "zod/v4";
import { getSession } from "../lib/auth";
import db from "../lib/db/db";
import { updateTitlePrices } from "../lib/pricing";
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
		.select([
			"c.id",
			"c.slug",
			"c.name",
			"c.num",
			"c.description",
			"t.slug as titleSlug",
			"hasAccess",
		])
		.where("t.slug", "=", titleSlug)
		.orderBy("c.num")
		.execute();
	const losQuery = db
		.selectFrom("learningObjectives as lo")
		.innerJoin("chapters as c", "lo.chapterId", "c.id")
		.innerJoin("titles as t", "c.titleId", "t.id")
		.leftJoin("evaluations as e", (join) =>
			join
				.onRef("e.loId", "=", "lo.id")
				.on("e.userId", "=", userId)
				.on("e.completedAt", "is not", null),
		)
		.where("t.slug", "=", titleSlug)
		.select((eb) => [
			"lo.id",
			"lo.name",
			"lo.chapterId",
			eb("e.completedAt", "is not", null).as("isCompleted"),
		])
		.orderBy("lo.num")
		.execute();
	const [chapters, los] = await Promise.all([chaptersQuery, losQuery]);
	return chapters.map((c) => ({
		...c,
		los: los
			.filter((lo) => lo.chapterId === c.id)
			.map((lo) => ({ ...lo, isCompleted: Boolean(lo.isCompleted) })),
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
		hasAccess: c.num <= 1,
		los: los
			.filter((lo) => lo.chapterId === c.id)
			.map((lo) => ({ ...lo, isCompleted: false })),
	}));
}

interface LastActivity {
	chapterHasAccess: boolean;
	chapterName: string;
	chapterSlug: string;
	chapterId: number;
	loId: number | null;
	loName: string | null;
	knowledgeGap?: string;
	numIncorrect: number;
}

interface ProgressResultCommon {
	lastActivity: LastActivity;
	titleId: number;
	titleName: string;
	titlePrice: number;
	titleCurrency: string;
	lastChapterLOs: {
		isCompleted: boolean;
		slug: string;
		id: number;
		name: string;
		knowledgeGap: string | null;
	}[];
}
type ProgressResult =
	| { status: "no-chapter"; common?: undefined }
	| {
			status: "suggest-lo";
			hasAccess: boolean;
			loId: number;
			loSlug: string;
			chapterId: number;
			chapterSlug: string;
			chapterName: string;
			chapterNum: number;
			loName: string;
			common: ProgressResultCommon | undefined;
			sameChapter: boolean;
	  }
	| {
			status: "needs-review";
			common: ProgressResultCommon;
	  }
	| {
			status: "all-done";
			common: ProgressResultCommon;
	  };

async function getProgress(
	slug: string,
	userId: string,
): Promise<ProgressResult> {
	// if just starting, suggest first LO of first chapter
	// current chapter is the chapter of the most recent completed evaluation
	// if incomplete LOs in current chapter, suggest next incomplete LO
	// if all LOs in current chapter are complete and there are no chapter evaluations and any evaluations have incorrect answers, suggest a chapter review or flashcards
	// if all LOs in current chapter are complete and there are chapter evaluations and the most recent chapter evaluation has more than one incorrect answer, suggest a chapter review or flashcards
	// if the current chapter is not the last chapter, suggest the first LO of the next chapter
	// if all chapters are complete, return all done

	const { titleId, titleName, titlePrice, titleCurrency } = await db
		.selectFrom("titles")
		.where("slug", "=", slug)
		.select([
			"id as titleId",
			"name as titleName",
			"price as titlePrice",
			"currency as titleCurrency",
		])
		.executeTakeFirstOrThrow();

	// last activity is the most recent completed evaluation
	const lastEvaluationQuery = db
		.selectFrom("evaluations as e")
		.leftJoin("learningObjectives as lo", "lo.id", "e.loId")
		.innerJoin("chapters as c", "c.id", "e.chapterId")
		.innerJoin("hasAccess as ha", (eb) =>
			eb.onRef("ha.chapterId", "=", "c.id").on("ha.userId", "=", userId),
		)
		.innerJoinLateral(
			(eb) =>
				eb
					.selectFrom("answers as a")
					.innerJoin("questions as q", "q.id", "a.questionId")
					.select((eb2) => [
						"q.evalId",
						eb2.fn
							.count<string>("a.id")
							.filterWhere("a.isCorrect", "=", false)
							.as("numIncorrect"),
					])
					.whereRef("q.evalId", "=", "e.id")
					.groupBy("q.evalId")
					.as("num_incorrect"),
			(join) => join.onTrue(),
		)
		.where("c.titleId", "=", titleId)
		.where("e.userId", "=", userId)
		.where("e.completedAt", "is not", null)
		.orderBy("e.completedAt", "desc")
		.limit(1)
		.select([
			"e.id as evaluationId",
			"lo.id as loId",
			"lo.name as loName",
			"lo.slug as loSlug",
			"e.createdAt",
			"c.id as chapterId",
			"c.slug as chapterSlug",
			"c.name as chapterName",
			"c.num as chapterNum",
			"e.knowledgeGap",
			"ha.hasAccess",
			"numIncorrect",
		]);
	const lastEvaluation = await lastEvaluationQuery.executeTakeFirst();

	if (!lastEvaluation) {
		// No completed evaluations yet - suggest first LO of first chapter
		const firstLO = await db
			.selectFrom("chapters as c")
			.innerJoin("learningObjectives as lo", "lo.chapterId", "c.id")
			.innerJoin("hasAccess as ha", (eb) =>
				eb.onRef("ha.chapterId", "=", "c.id").on("ha.userId", "=", userId),
			)
			.where("c.titleId", "=", titleId)
			.orderBy("c.num", "asc")
			.orderBy("lo.num", "asc")
			.select([
				"lo.id as loId",
				"lo.name as loName",
				"lo.slug as loSlug",
				"c.id as chapterId",
				"c.name as chapterName",
				"c.slug as chapterSlug",
				"c.num as chapterNum",
				"ha.hasAccess",
			])
			.executeTakeFirst();
		if (firstLO)
			return {
				status: "suggest-lo" as const,
				common: undefined,
				sameChapter: false,
				...firstLO,
			};
		return { status: "no-chapter" as const };
	}

	const lastActivity = {
		chapterId: lastEvaluation.chapterId,
		chapterName: lastEvaluation.chapterName,
		chapterSlug: lastEvaluation.chapterSlug,
		chapterNum: lastEvaluation.chapterNum,
		chapterHasAccess: lastEvaluation.hasAccess,
		loId: lastEvaluation.loId,
		loName: lastEvaluation.loName,
		knowledgeGap: lastEvaluation.knowledgeGap ?? undefined,
		numIncorrect: +lastEvaluation.numIncorrect,
	};
	const lastChapterLOs = await db
		.selectFrom("learningObjectives as lo")
		.leftJoin("evaluations as e", (join) =>
			join
				.onRef("e.loId", "=", "lo.id")
				.on("e.userId", "=", userId)
				.on("e.completedAt", "is not", null),
		)
		.where("lo.chapterId", "=", lastActivity.chapterId)
		.select((eb) => [
			"lo.id",
			"lo.name",
			"lo.slug",
			eb("e.completedAt", "is not", null).as("isCompleted"),
			"e.knowledgeGap",
		])
		.execute()
		.then((rows) =>
			rows.map((row) => ({
				...row,
				isCompleted: Boolean(row.isCompleted),
			})),
		);
	const common = {
		lastActivity,
		titleId,
		titleName,
		titlePrice,
		titleCurrency,
		lastChapterLOs,
	};

	// find incomplete LOs in same chapter
	const incompleteLOs = lastChapterLOs.filter((lo) => !lo.isCompleted);
	if (incompleteLOs[0])
		return {
			status: "suggest-lo" as const,
			common,
			sameChapter: true,
			chapterId: lastActivity.chapterId,
			chapterSlug: lastActivity.chapterSlug,
			chapterName: lastActivity.chapterName,
			chapterNum: lastActivity.chapterNum,
			loId: incompleteLOs[0].id,
			loSlug: incompleteLOs[0].slug,
			loName: incompleteLOs[0].name,
			hasAccess: lastActivity.chapterHasAccess,
		};

	// All LOs in current chapter are complete - check if chapter review is needed
	// Check if there are any chapter review evaluations for this chapter
	const chapterReviewEvaluations = await db
		.selectFrom("evaluations as e")
		.where("e.chapterId", "=", lastActivity.chapterId)
		.where("e.userId", "=", userId)
		.where("e.completedAt", "is not", null)
		.where("e.loId", "is", null)
		.orderBy("e.completedAt", "desc")
		.select(["e.id as evalId", "e.completedAt"])
		.execute();

	const determineNeedsReview = async () => {
		if (chapterReviewEvaluations.length === 0) {
			// No chapter evaluations - check if any LO evaluations have incorrect answers
			const evalsWithKnowledgeGap = await db
				.selectFrom("evaluations as e")
				.select("id")
				.where("e.chapterId", "=", lastActivity.chapterId)
				.where("e.userId", "=", userId)
				.where("e.completedAt", "is not", null)
				.where("e.knowledgeGap", "is not", null)
				.limit(1)
				.execute();
			return evalsWithKnowledgeGap.length > 0;
		}
		// Chapter evaluations exist - check if most recent has more than one incorrect answer
		const mostRecentReview = chapterReviewEvaluations[0];
		const incorrectCount = await db
			.selectFrom("questions as q")
			.innerJoin("answers as a", "a.questionId", "q.id")
			.where("q.evalId", "=", mostRecentReview.evalId)
			.where("a.userId", "=", userId)
			.where("a.isCorrect", "=", false)
			.select((eb) => eb.fn.count<number>("a.id").as("count"))
			.executeTakeFirst();
		return (incorrectCount?.count ?? 0) > 1;
	};
	const needsReview = await determineNeedsReview();

	if (needsReview) {
		// Suggest chapter review or flashcards - stay on current chapter
		return { status: "needs-review" as const, common };
	}

	// find lo in another chapter that has no evaluation or has an incomplete evaluation
	const nextLO = await db
		.selectFrom("learningObjectives as lo")
		.leftJoin("evaluations as e", (eb) =>
			eb
				.onRef("e.loId", "=", "lo.id")
				.on("e.userId", "=", userId)
				.on("e.completedAt", "is not", null),
		)
		.innerJoin("chapters as c", "c.id", "lo.chapterId")
		.innerJoin("hasAccess as ha", (eb) =>
			eb.onRef("ha.chapterId", "=", "c.id").on("ha.userId", "=", userId),
		)
		.where("c.titleId", "=", titleId)
		.where("lo.chapterId", "!=", lastActivity.chapterId)
		.where((eb) =>
			eb.or([
				eb("e.id", "is", null), // no evaluation
				eb("e.completedAt", "is", null), // incomplete evaluation
			]),
		)
		.orderBy("c.num", "asc")
		.orderBy("lo.num", "asc")
		.select([
			"lo.id as loId",
			"lo.name as loName",
			"lo.slug as loSlug",
			"c.id as chapterId",
			"c.name as chapterName",
			"c.slug as chapterSlug",
			"c.num as chapterNum",
			"ha.hasAccess",
		])
		.executeTakeFirst();
	if (nextLO)
		return {
			status: "suggest-lo" as const,
			common,
			sameChapter: false,
			...nextLO,
		};

	// All LOs are completed!
	return { status: "all-done" as const, common };
}

export const titlesRouter = createTRPCRouter({
	list: publicProcedure.query(getAllTitles),
	listWithChapters: publicProcedure.query(listWithChapters),
	bySlug: publicProcedure
		.input(z.object({ slug: z.string() }))
		.query(async ({ input: { slug } }) => {
			const title = await getTitle(slug);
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

			// Recalculate fixed prices for all currencies
			await updateTitlePrices(title.id);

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

				// Recalculate fixed prices for all currencies
				await updateTitlePrices(title.id);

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
