import * as z from "zod/v4";
import { trackAnalytics } from "../lib/analytics";
import db from "../lib/db/db";
import { adminProcedure, authedProcedure } from "./common";
import { createTRPCRouter } from "./init";

export const analyticsRouter = createTRPCRouter({
	trackEvent: authedProcedure
		.input(
			z.object({
				eventType: z.enum([
					"lesson_viewed",
					"page_scrolled",
					"answer_selected",
					"question_navigated",
					"answers_submitted",
					"feedback_viewed",
					"lesson_clicked",
					"paywall_displayed",
					"paywall_subscribe_clicked",
					"paywall_purchase_clicked",
				]),
				metadata: z.record(z.string(), z.unknown()).optional(),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			await trackAnalytics(
				input.eventType,
				ctx.session.userId,
				input.metadata ?? {},
			);
			return { success: true };
		}),

	getEvents: adminProcedure
		.input(
			z.object({
				userId: z.string().optional(),
				eventType: z.string().optional(),
				limit: z.number().min(1).max(100).default(50),
				offset: z.number().min(0).default(0),
			}),
		)
		.query(async ({ input }) => {
			let query = db
				.selectFrom("analyticsEvents")
				.innerJoin("users", "analyticsEvents.userId", "users.id")
				.select([
					"analyticsEvents.id",
					"analyticsEvents.eventType",
					"analyticsEvents.userId",
					"analyticsEvents.createdAt",
					"analyticsEvents.metadata",
					"analyticsEvents.processed",
					"users.name as userName",
					"users.email as userEmail",
				])
				.orderBy("analyticsEvents.createdAt", "desc")
				.limit(input.limit)
				.offset(input.offset);

			if (input.userId) {
				query = query.where("analyticsEvents.userId", "=", input.userId);
			}

			if (input.eventType) {
				query = query.where("analyticsEvents.eventType", "=", input.eventType);
			}

			const events = await query.execute();

			return events;
		}),

	getEventStats: adminProcedure.query(async () => {
		const stats = await db
			.selectFrom("analyticsEvents")
			.select(({ fn }) => [
				"eventType",
				fn.countAll().as("count"),
				fn.max("createdAt").as("lastOccurrence"),
			])
			.groupBy("eventType")
			.orderBy("count", "desc")
			.execute();

		return stats;
	}),

	getUserEvents: adminProcedure
		.input(z.object({ userId: z.string() }))
		.query(async ({ input }) => {
			const events = await db
				.selectFrom("analyticsEvents")
				.selectAll()
				.where("userId", "=", input.userId)
				.orderBy("createdAt", "desc")
				.limit(100)
				.execute();
			return events;
		}),
});
