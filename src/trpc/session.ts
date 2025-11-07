import { getRequestHeaders } from "@tanstack/react-start/server";
import { sql } from "kysely";
import * as z from "zod/v4";
import { auth } from "../lib/auth";
import db from "../lib/db/db";
import { createTRPCRouter, publicProcedure } from "./init";

export const sessionRouter = createTRPCRouter({
	getSession: publicProcedure.query(async () => {
		const session = await auth.api.getSession({
			headers: getRequestHeaders() as unknown as Headers,
		});
		if (!session) return null;
		return {
			id: session.session.id,
			userId: session.user.id,
			name: session.user.name,
			email: session.user.email,
			isAnonymous: session.user.isAnonymous ?? false,
			stripeCustomerId: session.user.stripe_customer_id,
			role: session.user.role,
		};
	}),

	getLatestTitleSlug: publicProcedure.query(async () => {
		const session = await auth.api.getSession({
			headers: getRequestHeaders() as unknown as Headers,
		});
		if (!session) return null;
		const row = await db
			.selectFrom("latestTitles")
			.select("slug")
			.where("userId", "=", session.user.id)
			.executeTakeFirst();
		if (!row) return null;
		return row.slug;
	}),

	getProgress: publicProcedure.query(async () => {
		const session = await auth.api.getSession({
			headers: getRequestHeaders() as unknown as Headers,
		});
		if (!session) return { status: "no-session" } as const;
		const row = await db
			.selectFrom("latestTitles")
			.select("slug")
			.where("userId", "=", session.user.id)
			.executeTakeFirst();
		if (!row) return { status: "no-title" } as const;

		const chaptersQuery = db
			.selectFrom("chapters as c")
			.innerJoin("latestTitles as lt", "lt.titleId", "c.titleId")
			.innerJoin("titles as t", "t.id", "lt.titleId")
			.innerJoin("hasAccess as ha", (join) =>
				join
					.onRef("ha.chapterId", "=", "c.id")
					.on("ha.userId", "=", session.user.id),
			)
			.where("lt.userId", "=", session.user.id)
			.select([
				"c.titleId",
				"t.slug as titleSlug",
				"t.name as titleName",
				"t.price as titlePrice",
				"c.id as chapterId",
				"c.slug as chapterSlug",
				"c.name as chapterName",
				"c.num as chapterNum",
				"ha.hasAccess",
			])
			.orderBy("c.num", "asc")
			.execute();

		const loProgressQuery = db
			.selectFrom("latestTitles as t")
			.innerJoin("chapters as c", "c.titleId", "t.titleId")
			.innerJoin("learningObjectives as lo", "lo.chapterId", "c.id")
			.leftJoin("evaluations as e", (join) =>
				join
					.onRef("e.loId", "=", "lo.id")
					.on("e.userId", "=", session.user.id)
					.on("completedAt", "is not", null),
			)
			.where("t.userId", "=", session.user.id)
			.select([
				"lo.id",
				"lo.chapterId",
				"lo.slug",
				"lo.name",
				"e.id as evalId",
				"e.knowledgeGap",
				"e.completedAt",
			])
			.orderBy("lo.num", "asc")
			.execute();

		// Get chapters with LO evaluations that have incorrect answers
		const loIncorrectAnswersQuery = db
			.selectFrom("evaluations as e")
			.innerJoin("learningObjectives as lo", "lo.id", "e.loId")
			.innerJoin("chapters as c", "c.id", "lo.chapterId")
			.innerJoin("latestTitles as t", "t.titleId", "c.titleId")
			.innerJoin("questions as q", "q.evalId", "e.id")
			.innerJoin("answers as a", (join) =>
				join
					.onRef("a.questionId", "=", "q.id")
					.on("a.userId", "=", session.user.id),
			)
			.where("t.userId", "=", session.user.id)
			.where("e.completedAt", "is not", null)
			.where("a.isCorrect", "=", false)
			.select(["c.id as chapterId"])
			.groupBy("c.id")
			.execute();

		// Get chapter review evaluations and their incorrect answer counts
		const chapterReviewsQuery = db
			.selectFrom("evaluations as e")
			.innerJoin("chapters as c", "c.id", "e.chapterId")
			.innerJoin("latestTitles as t", "t.titleId", "c.titleId")
			.leftJoin("questions as q", "q.evalId", "e.id")
			.leftJoin("answers as a", (join) =>
				join
					.onRef("a.questionId", "=", "q.id")
					.on("a.userId", "=", session.user.id)
					.on("a.isCorrect", "=", false),
			)
			.where("t.userId", "=", session.user.id)
			.where("e.loId", "is", null) // chapter reviews
			.where("e.completedAt", "is not", null)
			.select((eb) => [
				"c.id as chapterId",
				"e.id as evalId",
				"e.completedAt",
				eb.fn.count<string>("a.id").as("incorrectCount"),
			])
			.groupBy(["c.id", "e.id", "e.completedAt"])
			.orderBy("e.completedAt", "desc")
			.execute();

		const [chapters, loProgress, loIncorrectAnswers, chapterReviews] =
			await Promise.all([
				chaptersQuery,
				loProgressQuery,
				loIncorrectAnswersQuery,
				chapterReviewsQuery,
			]);
		if (chapters.length === 0) return { status: "no-chapters" } as const;

		const title = {
			id: chapters[0].titleId,
			slug: chapters[0].titleSlug,
			name: chapters[0].titleName,
			price: chapters[0].titlePrice,
		};
		return {
			status: "ok",
			title,
			chapters: chapters.map((chapter) => {
				const hasLoIncorrectAnswers = loIncorrectAnswers.some(
					(lo) => lo.chapterId === chapter.chapterId,
				);
				const chapterReviewList = chapterReviews.filter(
					(cr) => cr.chapterId === chapter.chapterId,
				);
				const mostRecentReview = chapterReviewList[0]; // already sorted by completedAt desc

				return {
					id: chapter.chapterId,
					slug: chapter.chapterSlug,
					name: chapter.chapterName,
					num: chapter.chapterNum,
					los: loProgress.filter((lo) => lo.chapterId === chapter.chapterId),
					hasLoIncorrectAnswers,
					hasChapterReviews: chapterReviewList.length > 0,
					mostRecentReviewIncorrectCount: mostRecentReview
						? +mostRecentReview.incorrectCount
						: 0,
				};
			}),
		} as const;
	}),

	getHistory: publicProcedure
		.input(z.object({ titleId: z.number() }))
		.query(async (ctx) => {
			const session = await auth.api.getSession({
				headers: getRequestHeaders() as unknown as Headers,
			});
			if (!session) return [];
			const titleId = ctx.input.titleId;
			const query = await db
				.with("evals", (eb) =>
					eb
						.selectFrom("evaluations as e")
						.select(["e.loId", "e.completedAt"])
						.innerJoin("learningObjectives as lo", "lo.id", "e.loId")
						.innerJoin("chapters as c", "c.id", "lo.chapterId")
						.where("c.titleId", "=", titleId)
						.where("e.userId", "=", session.user.id)
						.where("e.completedAt", "is not", null),
				)
				.with("start", (eb) =>
					eb
						.selectFrom("evals")
						.select((seb) => [
							seb.fn("date", [seb.fn.min("completedAt")]).as("d"),
						]),
				)
				.with("dates", (eb) =>
					eb
						.selectFrom("start")
						.select((seb) =>
							seb
								.fn<string>("generate_series", [
									"d",
									sql.raw("current_timestamp + '1 day'::interval"),
									sql.raw("'1 day'::interval"),
								])
								.as("d"),
						),
				)
				.with("evalDates", (eb) =>
					eb
						.selectFrom("dates")
						.crossJoin("evals")
						.whereRef("evals.completedAt", "<", "dates.d")
						.select((seb) => [
							"dates.d",
							seb.fn.count<string>("evals.loId").distinct().as("count"),
						])
						.groupBy("dates.d"),
				)
				.selectFrom("evalDates")
				.orderBy("evalDates.d", "asc")
				.select((eb) => [
					// cast to string so it doesn't get serialized as a Date
					eb
						.fn<string>("to_char", ["evalDates.d", sql.lit("YYYY-MM-DD")])
						.as("date"),
					"evalDates.count as count",
				]);
			const result = await query.execute();
			return result.map((entry) => ({
				date: entry.date,
				completedLOs: entry.count,
			}));
		}),
});
