import { TRPCError } from "@trpc/server";
import dayjs from "dayjs";
import z from "zod";
import { getSession } from "../lib/auth";
import db from "../lib/db/db";
import { createTRPCRouter, publicProcedure } from "./init";

export const adminProcedure = publicProcedure.use(async ({ ctx, next }) => {
	const session = await getSession();
	if (!session || session.role !== "admin")
		throw new TRPCError({ code: "UNAUTHORIZED" });
	return next({ ctx: { ...ctx, session } });
});

interface ChapterWithLOs {
	id: number;
	name: string;
	num: number;
	los: {
		id: number;
		name: string;
		description: string;
	}[];
}

export const adminRouter = createTRPCRouter({
	loadAllUsers: adminProcedure.query(async () => {
		return db
			.selectFrom("users")
			.select(["id", "name", "email", "role"])
			.orderBy("name")
			.execute();
	}),

	cleanAnonymousUsers: adminProcedure.mutation(async () => {
		const userIds = await db
			.selectFrom("users")
			.select(["id"])
			.where("isAnonymous", "=", true)
			.where("createdAt", "<", dayjs().subtract(3, "days").toDate())
			.where((eb) =>
				eb.not(
					eb.exists(
						eb
							.selectFrom("chapterAssessments")
							.whereRef("chapterAssessments.userId", "=", "users.id"),
					),
				),
			)
			.execute()
			.then((users) => users.map((u) => u.id));
		await db.transaction().execute(async (trx) => {
			await trx.deleteFrom("sessions").where("userId", "in", userIds).execute();
			await trx.deleteFrom("users").where("id", "in", userIds).execute();
		});
	}),

	updateUserRole: adminProcedure
		.input(z.object({ userId: z.string(), role: z.enum(["student", "admin"]) }))
		.mutation(async ({ ctx: { session }, input: { userId, role } }) => {
			await db
				.updateTable("users")
				.set({ role })
				.where("id", "=", userId)
				.execute();
			return { success: true };
		}),

	loadChaptersWithLOs: adminProcedure
		.input(z.object({ titleId: z.number() }))
		.query(async ({ input: { titleId } }) => {
			const chapters = await db
				.selectFrom("chapters as c")
				.leftJoin("learningObjectives as lo", "lo.chapterId", "c.id")
				.select([
					"c.id as chapterId",
					"c.name as chapterName",
					"c.num as chapterNum",
					"lo.id as loId",
					"lo.name as loName",
					"lo.description as loDescription",
				])
				.where("c.titleId", "=", titleId)
				.where((eb) =>
					eb.or([eb("lo.id", "is", null), eb("lo.deleted", "=", false)]),
				)
				.orderBy("c.num")
				.orderBy("lo.id")
				.execute();
			return chapters.reduce((acc, c) => {
				if (!acc.find((a) => a.id === c.chapterId)) {
					acc.push({
						id: c.chapterId,
						name: c.chapterName,
						num: c.chapterNum,
						los: [],
					});
				}
				if (c.loId) {
					const chapter = acc.find((a) => a.id === c.chapterId);
					chapter?.los.push({
						id: c.loId,
						name: c.loName ?? "",
						description: c.loDescription ?? "",
					});
				}
				return acc;
			}, [] as ChapterWithLOs[]);
		}),
});
