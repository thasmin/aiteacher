import dayjs from "dayjs";
import { sql } from "kysely";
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

	getEventCountsByType: adminProcedure
		.input(
			z.object({
				startDate: z.coerce.date().optional(),
				endDate: z.coerce.date().optional(),
			}),
		)
		.query(async ({ input }) => {
			let query = db
				.selectFrom("analyticsEvents")
				.select(({ fn }) => [
					"eventType",
					fn.countAll().as("count"),
					fn.min("createdAt").as("firstOccurrence"),
					fn.max("createdAt").as("lastOccurrence"),
				])
				.groupBy("eventType")
				.orderBy("count", "desc");

			if (input.startDate) {
				query = query.where("createdAt", ">=", input.startDate);
			}
			if (input.endDate) {
				query = query.where("createdAt", "<=", input.endDate);
			}

			return query.execute();
		}),

	getActiveUserCounts: adminProcedure.query(async () => {
		const today = dayjs().startOf("day");
		const dayAgo = today.subtract(1, "day").toDate();
		const weekAgo = today.subtract(7, "day").toDate();
		const monthAgo = today.subtract(30, "day").toDate();

		const [dau, wau, mau, totalUsers] = await Promise.all([
			db
				.selectFrom("analyticsEvents")
				.select(({ fn }) => fn.count(sql`DISTINCT user_id`).as("count"))
				.where("createdAt", ">=", dayAgo)
				.executeTakeFirst(),
			db
				.selectFrom("analyticsEvents")
				.select(({ fn }) => fn.count(sql`DISTINCT user_id`).as("count"))
				.where("createdAt", ">=", weekAgo)
				.executeTakeFirst(),
			db
				.selectFrom("analyticsEvents")
				.select(({ fn }) => fn.count(sql`DISTINCT user_id`).as("count"))
				.where("createdAt", ">=", monthAgo)
				.executeTakeFirst(),
			db
				.selectFrom("users")
				.select(({ fn }) => fn.countAll().as("count"))
				.where("isAnonymous", "=", false)
				.executeTakeFirst(),
		]);

		return {
			dau: Number(dau?.count ?? 0),
			wau: Number(wau?.count ?? 0),
			mau: Number(mau?.count ?? 0),
			totalUsers: Number(totalUsers?.count ?? 0),
		};
	}),

	getFunnelMetrics: adminProcedure.query(async () => {
		const [registered, startedTitle, completedLesson, completedTitle] =
			await Promise.all([
				db
					.selectFrom("analyticsEvents")
					.select(({ fn }) => fn.count(sql`DISTINCT user_id`).as("count"))
					.where("eventType", "=", "user_registered")
					.executeTakeFirst(),
				db
					.selectFrom("analyticsEvents")
					.select(({ fn }) => fn.count(sql`DISTINCT user_id`).as("count"))
					.where("eventType", "=", "title_started")
					.executeTakeFirst(),
				db
					.selectFrom("analyticsEvents")
					.select(({ fn }) => fn.count(sql`DISTINCT user_id`).as("count"))
					.where("eventType", "=", "lesson_completed")
					.executeTakeFirst(),
				db
					.selectFrom("analyticsEvents")
					.select(({ fn }) => fn.count(sql`DISTINCT user_id`).as("count"))
					.where("eventType", "=", "title_completed")
					.executeTakeFirst(),
			]);

		return [
			{ stage: "Registered", count: Number(registered?.count ?? 0) },
			{ stage: "Started Title", count: Number(startedTitle?.count ?? 0) },
			{ stage: "Completed Lesson", count: Number(completedLesson?.count ?? 0) },
			{ stage: "Completed Title", count: Number(completedTitle?.count ?? 0) },
		];
	}),

	getRecentActivity: adminProcedure
		.input(z.object({ limit: z.number().min(1).max(50).default(20) }))
		.query(async ({ input }) => {
			const events = await db
				.selectFrom("analyticsEvents")
				.innerJoin("users", "analyticsEvents.userId", "users.id")
				.select([
					"analyticsEvents.id",
					"analyticsEvents.eventType",
					"analyticsEvents.userId",
					"analyticsEvents.createdAt",
					"analyticsEvents.metadata",
					"users.name as userName",
					"users.email as userEmail",
				])
				.orderBy("analyticsEvents.createdAt", "desc")
				.limit(input.limit)
				.execute();
			return events;
		}),

	getTopUsersByEngagement: adminProcedure
		.input(z.object({ limit: z.number().min(1).max(50).default(10) }))
		.query(async ({ input }) => {
			const users = await db
				.selectFrom("analyticsEvents")
				.innerJoin("users", "analyticsEvents.userId", "users.id")
				.select(({ fn }) => [
					"analyticsEvents.userId",
					"users.name",
					"users.email",
					fn.countAll().as("eventCount"),
					fn.max("analyticsEvents.createdAt").as("lastActive"),
				])
				.where("users.isAnonymous", "=", false)
				.groupBy(["analyticsEvents.userId", "users.name", "users.email"])
				.orderBy("eventCount", "desc")
				.limit(input.limit)
				.execute();

			return users.map((u) => ({
				...u,
				eventCount: Number(u.eventCount),
			}));
		}),

	getDailyActiveUsers: adminProcedure
		.input(z.object({ days: z.number().min(1).max(90).default(30) }))
		.query(async ({ input }) => {
			const startDate = dayjs().startOf("day").subtract(input.days, "day").toDate();

			const dailyUsers = await db
				.selectFrom("analyticsEvents")
				.select([
					sql<string>`DATE(created_at)`.as("date"),
					sql<number>`COUNT(DISTINCT user_id)`.as("count"),
				])
				.where("createdAt", ">=", startDate)
				.groupBy(sql`DATE(created_at)`)
				.orderBy("date", "asc")
				.execute();

			return dailyUsers.map((d) => ({
				date: d.date,
				count: Number(d.count),
			}));
		}),

	getUserLearningStats: adminProcedure
		.input(z.object({ userId: z.string() }))
		.query(async ({ input }) => {
			const [
				titlesStarted,
				titlesCompleted,
				lessonsCompleted,
				chaptersCompleted,
				totalEvents,
				flashcardsReviewed,
				firstActivity,
				lastActivity,
			] = await Promise.all([
				db
					.selectFrom("analyticsEvents")
					.select(({ fn }) => fn.countAll().as("count"))
					.where("userId", "=", input.userId)
					.where("eventType", "=", "title_started")
					.executeTakeFirst(),
				db
					.selectFrom("analyticsEvents")
					.select(({ fn }) => fn.countAll().as("count"))
					.where("userId", "=", input.userId)
					.where("eventType", "=", "title_completed")
					.executeTakeFirst(),
				db
					.selectFrom("analyticsEvents")
					.select(({ fn }) => fn.countAll().as("count"))
					.where("userId", "=", input.userId)
					.where("eventType", "=", "lesson_completed")
					.executeTakeFirst(),
				db
					.selectFrom("analyticsEvents")
					.select(({ fn }) => fn.countAll().as("count"))
					.where("userId", "=", input.userId)
					.where("eventType", "=", "chapter_completed")
					.executeTakeFirst(),
				db
					.selectFrom("analyticsEvents")
					.select(({ fn }) => fn.countAll().as("count"))
					.where("userId", "=", input.userId)
					.executeTakeFirst(),
				db
					.selectFrom("analyticsEvents")
					.select(({ fn }) => fn.countAll().as("count"))
					.where("userId", "=", input.userId)
					.where("eventType", "=", "flashcards_reviewed")
					.executeTakeFirst(),
				db
					.selectFrom("analyticsEvents")
					.select(({ fn }) => fn.min("createdAt").as("date"))
					.where("userId", "=", input.userId)
					.executeTakeFirst(),
				db
					.selectFrom("analyticsEvents")
					.select(({ fn }) => fn.max("createdAt").as("date"))
					.where("userId", "=", input.userId)
					.executeTakeFirst(),
			]);

			return {
				titlesStarted: Number(titlesStarted?.count ?? 0),
				titlesCompleted: Number(titlesCompleted?.count ?? 0),
				lessonsCompleted: Number(lessonsCompleted?.count ?? 0),
				chaptersCompleted: Number(chaptersCompleted?.count ?? 0),
				totalEvents: Number(totalEvents?.count ?? 0),
				flashcardsReviewed: Number(flashcardsReviewed?.count ?? 0),
				firstActivity: firstActivity?.date ?? null,
				lastActivity: lastActivity?.date ?? null,
			};
		}),

	getUserScoresByChapter: adminProcedure
		.input(z.object({ userId: z.string() }))
		.query(async ({ input }) => {
			const evaluations = await db
				.selectFrom("evaluations as e")
				.innerJoin("chapters as c", "e.chapterId", "c.id")
				.innerJoin("titles as t", "c.titleId", "t.id")
				.leftJoin("questions as q", "q.evalId", "e.id")
				.leftJoin("answers as a", (join) =>
					join
						.onRef("a.questionId", "=", "q.id")
						.on("a.userId", "=", input.userId),
				)
				.select([
					"c.id as chapterId",
					"c.name as chapterName",
					"c.num as chapterNum",
					"t.name as titleName",
					"t.slug as titleSlug",
					sql<number>`COUNT(q.id)`.as("totalQuestions"),
					sql<number>`COUNT(CASE WHEN a.is_correct = true THEN 1 END)`.as(
						"correctAnswers",
					),
				])
				.where("e.userId", "=", input.userId)
				.groupBy(["c.id", "c.name", "c.num", "t.name", "t.slug"])
				.orderBy(["t.name", "c.num"])
				.execute();

			return evaluations.map((e) => ({
				chapterId: e.chapterId,
				chapterName: e.chapterName,
				chapterNum: e.chapterNum,
				titleName: e.titleName,
				titleSlug: e.titleSlug,
				totalQuestions: Number(e.totalQuestions),
				correctAnswers: Number(e.correctAnswers),
				score:
					Number(e.totalQuestions) > 0
						? Math.round(
								(Number(e.correctAnswers) / Number(e.totalQuestions)) * 100,
							)
						: 0,
			}));
		}),

	getUserStudyPatterns: adminProcedure
		.input(z.object({ userId: z.string(), days: z.number().default(30) }))
		.query(async ({ input }) => {
			const startDate = dayjs().subtract(input.days, "day").toDate();

			const dailyActivity = await db
				.selectFrom("analyticsEvents")
				.select([
					sql<string>`DATE(created_at)`.as("date"),
					sql<number>`COUNT(*)`.as("eventCount"),
				])
				.where("userId", "=", input.userId)
				.where("createdAt", ">=", startDate)
				.groupBy(sql`DATE(created_at)`)
				.orderBy("date", "asc")
				.execute();

			const sessionsPerWeek = await db
				.selectFrom("analyticsEvents")
				.select([
					sql<string>`TO_CHAR(created_at, 'IYYY-IW')`.as("week"),
					sql<number>`COUNT(DISTINCT DATE(created_at))`.as("activeDays"),
				])
				.where("userId", "=", input.userId)
				.where("createdAt", ">=", startDate)
				.groupBy(sql`TO_CHAR(created_at, 'IYYY-IW')`)
				.orderBy("week", "asc")
				.execute();

			return {
				dailyActivity: dailyActivity.map((d) => ({
					date: d.date,
					eventCount: Number(d.eventCount),
				})),
				sessionsPerWeek: sessionsPerWeek.map((s) => ({
					week: s.week,
					activeDays: Number(s.activeDays),
				})),
				totalActiveDays: dailyActivity.length,
				averageEventsPerDay:
					dailyActivity.length > 0
						? Math.round(
								dailyActivity.reduce(
									(sum, d) => sum + Number(d.eventCount),
									0,
								) / dailyActivity.length,
							)
						: 0,
			};
		}),

	getUserDropoutAnalysis: adminProcedure
		.input(z.object({ userId: z.string() }))
		.query(async ({ input }) => {
			const startedLessons = await db
				.selectFrom("analyticsEvents")
				.select(["metadata"])
				.where("userId", "=", input.userId)
				.where("eventType", "=", "lesson_started")
				.execute();

			const completedLessons = await db
				.selectFrom("analyticsEvents")
				.select(["metadata"])
				.where("userId", "=", input.userId)
				.where("eventType", "=", "lesson_completed")
				.execute();

			const startedLoIds = new Set(
				startedLessons
					.map((e) => e.metadata?.loId)
					.filter((id): id is number => typeof id === "number"),
			);
			const completedLoIds = new Set(
				completedLessons
					.map((e) => e.metadata?.loId)
					.filter((id): id is number => typeof id === "number"),
			);

			const incompleteLoIds = [...startedLoIds].filter(
				(id) => !completedLoIds.has(id),
			);

			let incompleteLessons: {
				id: number;
				name: string;
				chapterName: string;
			}[] = [];
			if (incompleteLoIds.length > 0) {
				incompleteLessons = await db
					.selectFrom("learningObjectives as lo")
					.innerJoin("chapters as c", "lo.chapterId", "c.id")
					.select(["lo.id", "lo.name", "c.name as chapterName"])
					.where("lo.id", "in", incompleteLoIds)
					.execute();
			}

			return {
				lessonsStarted: startedLoIds.size,
				lessonsCompleted: completedLoIds.size,
				completionRate:
					startedLoIds.size > 0
						? Math.round((completedLoIds.size / startedLoIds.size) * 100)
						: 100,
				incompleteLessons,
			};
		}),

	getRecentlyActiveUsers: adminProcedure
		.input(z.object({ limit: z.number().min(1).max(50).default(10) }))
		.query(async ({ input }) => {
			const users = await db
				.selectFrom("analyticsEvents")
				.innerJoin("users", "analyticsEvents.userId", "users.id")
				.leftJoin(
					"userEventSummaries",
					"analyticsEvents.userId",
					"userEventSummaries.userId",
				)
				.select(({ fn }) => [
					"analyticsEvents.userId",
					"users.name",
					"users.email",
					fn.max("analyticsEvents.createdAt").as("lastActivity"),
					fn.countAll().as("eventCount"),
					"userEventSummaries.funnelStage",
					"userEventSummaries.engagementLevel",
					"userEventSummaries.lastEventAt",
				])
				.where("users.isAnonymous", "=", false)
				.groupBy([
					"analyticsEvents.userId",
					"users.name",
					"users.email",
					"userEventSummaries.funnelStage",
					"userEventSummaries.engagementLevel",
					"userEventSummaries.lastEventAt",
				])
				.orderBy("lastActivity", "desc")
				.limit(input.limit)
				.execute();

			if (users.length === 0) return [];

			const userIds = users.map((u) => u.userId);
			const evaluationCounts = await db
				.selectFrom("evaluations")
				.select(({ fn }) => ["userId", fn.countAll().as("count")])
				.where("userId", "in", userIds)
				.where("completedAt", "is not", null)
				.groupBy("userId")
				.execute();

			const evalCountMap = new Map(
				evaluationCounts.map((e) => [e.userId, Number(e.count)]),
			);

			return users.map((u) => {
				const lastActivity = u.lastActivity
					? new Date(u.lastActivity).getTime()
					: 0;
				const lastSummaryAt = u.lastEventAt
					? new Date(u.lastEventAt).getTime()
					: 0;
				// Use 2-second buffer to account for timestamp precision
				const hasNewEvents =
					u.funnelStage && lastActivity > lastSummaryAt + 2000;

				return {
					userId: u.userId,
					name: u.name,
					email: u.email,
					lastActivity: u.lastActivity,
					eventCount: Number(u.eventCount),
					completedEvaluations: evalCountMap.get(u.userId) ?? 0,
					funnelStage: u.funnelStage,
					engagementLevel: u.engagementLevel,
					hasNewEvents,
				};
			});
		}),
});
