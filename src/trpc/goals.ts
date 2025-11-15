import { TRPCError } from "@trpc/server";
import * as z from "zod/v4";
import { toError } from "../lib/errors";
import { notifyBugsnag } from "../../postgres/utils";
import db from "../lib/db/db";
import { authedProcedure } from "./common";
import { createTRPCRouter } from "./init";

export const goalsRouter = createTRPCRouter({
	getGoal: authedProcedure
		.input(z.object({ titleId: z.number() }))
		.query(async ({ ctx, input }) => {
			try {
				return db
					.selectFrom("goals")
					.select(["targetDate"])
					.where("userId", "=", ctx.session.userId)
					.where("titleId", "=", input.titleId)
					.executeTakeFirst()
					.then((r) => r ?? null);
			} catch (error) {
				notifyBugsnag("Error fetching goal", toError(error));
				throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
			}
		}),

	setGoal: authedProcedure
		.input(z.object({ titleId: z.number(), targetDate: z.string().date() }))
		.mutation(async ({ ctx, input }) => {
			try {
				const existingGoal = await db
					.selectFrom("goals")
					.select("id")
					.where("userId", "=", ctx.session.userId)
					.where("titleId", "=", input.titleId)
					.executeTakeFirst();
				if (existingGoal) {
					await db
						.updateTable("goals")
						.set({ targetDate: input.targetDate, updatedAt: new Date() })
						.where("id", "=", existingGoal.id)
						.execute();
					return { success: true, updated: true };
				}
				await db
					.insertInto("goals")
					.values({
						userId: ctx.session.userId,
						titleId: input.titleId,
						targetDate: input.targetDate,
					})
					.execute();
				return { success: true, updated: false };
			} catch (error) {
				notifyBugsnag("Error setting goal", toError(error));
				throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
			}
		}),

	deleteGoal: authedProcedure
		.input(z.object({ titleId: z.number() }))
		.mutation(async ({ ctx, input }) => {
			try {
				await db
					.deleteFrom("goals")
					.where("userId", "=", ctx.session.userId)
					.where("titleId", "=", input.titleId)
					.execute();
				return { success: true };
			} catch (error) {
				notifyBugsnag("Error deleting goal", toError(error));
				throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
			}
		}),
});
