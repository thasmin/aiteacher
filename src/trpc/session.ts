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
				"t.currency as titleCurrency",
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
				"e.knowledgeGap",
				"e.completedAt",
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
			currency: chapters[0].titleCurrency,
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
