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
			.select((eb) => [
				"c.titleId",
				"t.slug as titleSlug",
				"t.name as titleName",
				"t.price as titlePrice",
				"c.id as chapterId",
				"c.slug as chapterSlug",
				"c.name as chapterName",
				"c.num as chapterNum",
				"ha.hasAccess",
				eb
					.exists(
						eb
							.selectFrom("chapterAssessments as ca")
							.whereRef("ca.chapterId", "=", "c.id")
							.where("ca.userId", "=", session.user.id),
					)
					.as("hasAssessment"),
			])
			.orderBy("c.num", "asc")
			.execute();

		const loProgressQuery = db
			.selectFrom("latestTitles as t")
			.innerJoin("chapters as c", "c.titleId", "t.titleId")
			.innerJoin("learningObjectives as lo", "lo.chapterId", "c.id")
			.leftJoin("latestEvaluations as e", (join) =>
				join.onRef("e.loId", "=", "lo.id").on("e.userId", "=", session.user.id),
			)
			.where("t.userId", "=", session.user.id)
			.select((eb) => [
				"lo.id",
				"lo.chapterId",
				"lo.slug",
				"lo.name",
				eb.fn.coalesce("e.score", eb.lit(0)).as("score"),
				"e.knowledgeGap",
			])
			.orderBy("lo.num", "asc")
			.execute();

		const [chapters, loProgress] = await Promise.all([
			chaptersQuery,
			loProgressQuery,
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
			chapters: chapters.map((chapter) => ({
				id: chapter.chapterId,
				slug: chapter.chapterSlug,
				name: chapter.chapterName,
				num: chapter.chapterNum,
				los: loProgress.filter((lo) => lo.chapterId === chapter.chapterId),
				hasAssessment: chapter.hasAssessment,
			})),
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
						.selectFrom("latestEvaluations as e")
						.select(["e.loId", "e.gradedAt"])
						.innerJoin("learningObjectives as lo", "lo.id", "e.loId")
						.innerJoin("chapters as c", "c.id", "lo.chapterId")
						.where("c.titleId", "=", titleId)
						.where("e.userId", "=", session.user.id)
						.where("e.score", ">=", 90),
				)
				.with("assessments", (eb) =>
					eb
						.selectFrom("chapterAssessments as ca")
						.select(["ca.chapterId", "ca.createdAt"])
						.innerJoin("chapters as c", "c.id", "ca.chapterId")
						.where("c.titleId", "=", titleId)
						.where("ca.userId", "=", session.user.id),
				)
				.with("start", (eb) =>
					eb
						.selectFrom((eb2) =>
							eb2
								.selectFrom("evals")
								.select(["gradedAt as d"])
								.unionAll((eb2) =>
									eb2.selectFrom("assessments").select(["createdAt as d"]),
								)
								.as("allDates"),
						)
						.select((seb) => [seb.fn("date", [seb.fn.min("d")]).as("d")]),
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
						.whereRef("evals.gradedAt", "<", "dates.d")
						.select((seb) => [
							"dates.d",
							seb.fn.count<number>("evals.loId").distinct().as("count"),
						])
						.groupBy("dates.d"),
				)
				.with("assessmentDates", (eb) =>
					eb
						.selectFrom("dates")
						.crossJoin("assessments")
						.whereRef("assessments.createdAt", "<", "dates.d")
						.select((seb) => [
							"dates.d",
							seb.fn
								.count<number>("assessments.chapterId")
								.distinct()
								.as("count"),
						])
						.groupBy("dates.d"),
				)
				.selectFrom("evalDates")
				.innerJoin("assessmentDates", (join) =>
					join.onRef("evalDates.d", "=", "assessmentDates.d"),
				)
				.orderBy("evalDates.d", "asc")
				.select((eb) => [
					// cast to string so it doesn't get serialized as a Date
					eb
						.fn<string>("to_char", ["evalDates.d", sql.lit("YYYY-MM-DD")])
						.as("date"),
					"assessmentDates.count as assessments",
					"evalDates.count as evals",
				]);
			return query.execute();
		}),
});
