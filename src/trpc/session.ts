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
