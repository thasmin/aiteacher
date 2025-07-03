import { getHeaders } from "@tanstack/react-start/server";
import { sql } from "kysely";
import { auth } from "../lib/auth";
import db from "../lib/db/db";
import { createTRPCRouter, publicProcedure } from "./init";

export const sessionRouter = createTRPCRouter({
	getSession: publicProcedure.query(async () => {
		const session = await auth.api.getSession({
			headers: getHeaders() as unknown as Headers,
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
			headers: getHeaders() as unknown as Headers,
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
			headers: getHeaders() as unknown as Headers,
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
				"c.id as chapterId",
				"c.slug as chapterSlug",
				"c.name as chapterName",
				"c.num as chapterNum",
				"ha.hasAccess",
			])
			.execute();

		const loProgressQuery = db
			.selectFrom("latestTitles as t")
			.innerJoin("chapters as c", "c.titleId", "t.titleId")
			.innerJoin("learningObjectives as lo", "lo.chapterId", "c.id")
			.leftJoin(
				(eb) =>
					eb
						.selectFrom("evaluations as e2")
						.select((eb) => ["e2.loId", eb.fn.max("e2.score").as("score")])
						.where("e2.userId", "=", session.user.id)
						.groupBy("e2.loId")
						.as("loScores"),
				(join) => join.onRef("lo.id", "=", "loScores.loId"),
			)
			.where("t.userId", "=", session.user.id)
			.select((eb) => [
				"lo.id",
				"lo.chapterId",
				"lo.slug",
				"lo.name",
				eb.fn.coalesce("loScores.score", eb.lit(0)).as("score"),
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

	getHistory: publicProcedure.query(async () => {
		const session = await auth.api.getSession({
			headers: getHeaders() as unknown as Headers,
		});
		if (!session) return [];
		const rows = await db
			.selectFrom((eb) =>
				eb
					.selectFrom("evaluations as e")
					.where("e.userId", "=", session.user.id)
					.where("e.gradedAt", "is not", null)
					.select(["e.gradedAt as date"])
					.unionAll((eb) =>
						eb
							.selectFrom("chapterAssessments as ca")
							.where("ca.userId", "=", session.user.id)
							.select(["ca.createdAt as date"]),
					)
					.as("dates"),
			)
			// TODO: get user's time zone from browser or profile
			.select((eb) => [
				eb.fn
					.count<number>(
						eb.fn("date", [sql.raw("date at time zone 'us/eastern'")]),
					)
					.as("count"),
				eb
					.fn<Date>("date", [sql.raw("date at time zone 'us/eastern'")])
					.as("date"),
			])
			.groupBy((eb) =>
				eb.fn("date", [sql.raw("date at time zone 'us/eastern'")]),
			)
			.orderBy("date", "asc")
			.execute();
		return rows;
	}),
});
