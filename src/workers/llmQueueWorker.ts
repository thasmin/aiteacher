import dayjs from "dayjs";
import { sql } from "kysely";
import { runMigrations } from "../../postgres/migrations";
import {
	log,
	logError,
	notifyBugsnag,
	startBugsnag,
} from "../../postgres/utils";
import { SUMMARY_STALENESS_BUFFER_INTERVAL } from "../lib/analytics/constants";
import { getEventTypeLabel } from "../lib/analytics/formatEvent";
import db from "../lib/db/db";
import { toError } from "../lib/errors";
import generateFlashcardsForUser from "../lib/openai/generateFlashcardsForUser";
import getAnswerFeedback from "../lib/openai/getAnswerFeedback";
import operations from "../lib/openai/operations";
import { checkAllLearningObjectivesCompleted } from "../trpc/chapters";
import {
	type ChapterReviewJob,
	createChapterReviewJob,
	createFlashcardsJob,
	type FeedbackJob,
	type FlashcardsJob,
	isChapterReviewJob,
	isEvaluationKnowledgeGapJob,
	isFeedbackJob,
	isFlashcardsJob,
	QueueJobSchema,
} from "./jobTypes";
import { getBoss } from "./pgBoss";
import { startPriceUpdateScheduler } from "./priceUpdateJob";

const queryFlashcards = async (job: FlashcardsJob) => {
	const { chapterId, titleId, userId } = job;
	const { timestamp } = job;

	const newerEvals = await db
		.selectFrom("evaluations as e")
		.innerJoin("learningObjectives as lo", "e.loId", "lo.id")
		.where("lo.chapterId", "=", chapterId)
		.where("e.userId", "=", userId)
		.where("e.completedAt", ">", new Date(timestamp))
		.select("e.id")
		.execute();
	if (newerEvals.length > 0) {
		log(
			"Skipping flashcard generation for chapterId",
			chapterId,
			"userId",
			userId,
			"due to newer evaluations",
		);
		return;
	}

	log("Generating flashcards for chapterId", chapterId, "userId", userId);
	await generateFlashcardsForUser(titleId, chapterId, userId);
	log("Generated flashcards for chapterId", chapterId, "userId", userId);
};

const queryFeedback = async (job: FeedbackJob) => {
	const { evalId, answerIds, userId } = job;

	log("Processing feedback for evalId", evalId, "userId", userId);

	try {
		// Step 1: Get answer feedback (parallel)
		await Promise.all(answerIds.map((id) => getAnswerFeedback(id)));
		log("Completed answer feedback for", answerIds.length, "answers");

		// Step 2: Queue flashcards if chapter is complete
		try {
			const evaluation = await db
				.selectFrom("evaluations as e")
				.innerJoin("learningObjectives as lo", "e.loId", "lo.id")
				.innerJoin("chapters as c", "lo.chapterId", "c.id")
				.select(["lo.chapterId", "c.titleId"])
				.where("e.id", "=", evalId)
				.executeTakeFirst();

			if (evaluation) {
				const allCompleted = await checkAllLearningObjectivesCompleted(
					evaluation.chapterId,
					userId,
				);

				if (allCompleted) {
					const boss = await getBoss();
					const flashcardsJob = createFlashcardsJob({
						chapterId: evaluation.chapterId,
						titleId: evaluation.titleId,
						userId: userId,
					});
					await boss.send({
						name: "llm-queue",
						data: flashcardsJob,
					});
					log(
						"Queued flashcard generation for chapterId",
						evaluation.chapterId,
					);

					// Queue chapter review lesson generation
					const chapterReviewJob = createChapterReviewJob({
						chapterId: evaluation.chapterId,
						userId: userId,
					});
					await boss.send({
						name: "llm-queue",
						data: chapterReviewJob,
					});
					log(
						"Queued chapter review generation for chapterId",
						evaluation.chapterId,
					);
				}
			}
		} catch (error) {
			logError("Error queueing flashcard generation:", toError(error));
			// Don't throw - this shouldn't block the main feedback flow
		}

		log("Completed all feedback processing for evalId", evalId);
	} catch (error) {
		notifyBugsnag(
			`Error processing feedback for evalId ${evalId}:`,
			toError(error),
		);
		throw error;
	}
};

const handleEvaluationKnowledgeGapJob = async (job: {
	query: "evaluationKnowledgeGap";
	evalId: number;
	userId: string;
	timestamp: number;
}) => {
	const { evalId, userId } = job;

	log(
		"Processing evaluation knowledge gap for evalId",
		evalId,
		"userId",
		userId,
	);

	const evalContext = await db
		.selectFrom("evaluations as e")
		.leftJoin("learningObjectives as lo", "e.loId", "lo.id")
		.innerJoin("chapters as c", "e.chapterId", "c.id")
		.innerJoin("titles as t", "c.titleId", "t.id")
		.select([
			"t.name as titleName",
			"c.name as chapterName",
			"lo.name as loName",
			"lo.description as loDescription",
		])
		.where("e.id", "=", evalId)
		.where("e.userId", "=", userId)
		.executeTakeFirstOrThrow();

	const questionsWithAnswers = await db
		.selectFrom("questions as q")
		.innerJoin("answers as a", "q.id", "a.questionId")
		.select(["q.text as questionText", "q.type", "a.answerText", "a.isCorrect"])
		.where("q.evalId", "=", evalId)
		.execute();

	// Only generate knowledge gap if there are incorrect answers
	if (
		questionsWithAnswers.some(
			(q) => q.isCorrect === false || q.isCorrect === null,
		)
	) {
		const answerDescription = (qd: (typeof questionsWithAnswers)[0]) => {
			return `The student was asked a multiple choice question "${qd.questionText}" and ${qd.isCorrect ? "answered correctly" : "answered incorrectly"}`;
		};
		const answerDescriptions = questionsWithAnswers
			.map(answerDescription)
			.join("\n");

		const loDetails = evalContext.loName
			? `Your student is trying to learn the learning objective "${evalContext.loName}" which is defined as "${evalContext.loDescription}".`
			: "";
		const knowledgeGapResult = await operations.parse.knowledgeGapFromAnswers({
			titleName: evalContext.titleName,
			chapterName: evalContext.chapterName,
			loDetails,
			answerDescriptions,
		});

		await db
			.updateTable("evaluations")
			.set({ knowledgeGap: knowledgeGapResult.knowledgeGap })
			.where("id", "=", evalId)
			.execute();
	}

	log("Completed knowledge gap processing for evalId", evalId);
};

const queryChapterReview = async (job: ChapterReviewJob) => {
	const { chapterId, userId, timestamp } = job;

	log("Processing chapter review for chapterId", chapterId, "userId", userId);

	try {
		// Check for newer evaluations to skip stale jobs
		const newerEvals = await db
			.selectFrom("evaluations as e")
			.innerJoin("learningObjectives as lo", "e.loId", "lo.id")
			.where("lo.chapterId", "=", chapterId)
			.where("e.userId", "=", userId)
			.where("e.completedAt", ">", new Date(timestamp))
			.select("e.id")
			.execute();

		if (newerEvals.length > 0) {
			log(
				"Skipping chapter review for chapterId",
				chapterId,
				"userId",
				userId,
				"due to newer evaluations",
			);
			return;
		}

		// Get chapter and title info
		const chapter = await db
			.selectFrom("chapters as c")
			.innerJoin("titles as t", "c.titleId", "t.id")
			.select(["c.id", "c.name as chapterName", "t.name as titleName"])
			.where("c.id", "=", chapterId)
			.executeTakeFirstOrThrow();

		// Check for existing unfinished chapter review evaluations
		const unfinishedReviewId = await db
			.selectFrom("evaluations as e")
			.where("e.chapterId", "=", chapter.id)
			.where("e.loId", "is", null) // chapter review
			.where("e.userId", "=", userId)
			.where("e.completedAt", "is", null) // not completed
			.select("id")
			.executeTakeFirst()
			.then((evl) => evl?.id);

		if (unfinishedReviewId) {
			log(
				"Unfinished chapter review already exists for chapterId",
				chapterId,
				"userId",
				userId,
				"evalId",
				unfinishedReviewId,
			);
			return;
		}

		// Validate that all learning objectives in the chapter are completed
		const allCompleted = await checkAllLearningObjectivesCompleted(
			chapterId,
			userId,
		);

		if (!allCompleted) {
			log(
				"Not all learning objectives completed for chapterId",
				chapterId,
				"userId",
				userId,
				"- skipping chapter review generation",
			);
			return;
		}

		// Get all completed LO evaluations with their knowledge gaps
		const completedEvaluations = await db
			.selectFrom("evaluations as e")
			.innerJoin("learningObjectives as lo", "e.loId", "lo.id")
			.select(["e.id as evalId", "lo.name as loName", "e.knowledgeGap"])
			.where("lo.chapterId", "=", chapter.id)
			.where("e.userId", "=", userId)
			.where("e.completedAt", "is not", null)
			.execute();

		if (completedEvaluations.length === 0) {
			log(
				"No completed learning objectives found for chapterId",
				chapterId,
				"userId",
				userId,
			);
			return;
		}

		// Collect LO knowledge gaps
		const loKnowledgeGaps = completedEvaluations
			.map(
				(e) =>
					`${e.loName}: ${e.knowledgeGap || "No specific gaps identified"}`,
			)
			.join("\n\n");

		// Collect all incorrect answers from all evaluations
		const incorrectAnswers = await db
			.selectFrom("questions as q")
			.innerJoin("answers as a", "q.id", "a.questionId")
			.select([
				"q.text as questionText",
				"q.type",
				"a.answerText",
				"a.isCorrect",
			])
			.where(
				"q.evalId",
				"in",
				completedEvaluations.map((e) => e.evalId),
			)
			.where("a.isCorrect", "=", false)
			.execute();

		const incorrectAnswersText = incorrectAnswers
			.map((a) => {
				if (a.type === "multiple_choice") {
					return `Question: ${a.questionText}\nStudent answered incorrectly`;
				}
				return `Question: ${a.questionText}\nStudent's answer: ${a.answerText}`;
			})
			.join("\n\n");

		log("Generating chapter review content for chapterId", chapterId);

		// Generate chapter review lesson and questions
		const reviewContent = await operations.parse.chapterReviewContent({
			titleName: chapter.titleName,
			chapterName: chapter.chapterName,
			loKnowledgeGaps,
			incorrectAnswers: incorrectAnswersText || "No incorrect answers recorded",
		});

		log("Creating chapter review evaluation for chapterId", chapterId);

		// Create chapter review evaluation (lo_id = NULL, chapter_id set)
		const reviewEvaluation = await db
			.insertInto("evaluations")
			.values({
				chapterId: chapter.id,
				loId: null, // NULL for chapter reviews
				userId: userId,
				lesson: reviewContent.lesson,
				knowledgeGap: reviewContent.overallGap,
				completedAt: null, // Not completed yet
			})
			.returning("id")
			.executeTakeFirstOrThrow();

		log("Creating questions for chapter review evalId", reviewEvaluation.id);

		// Create questions for the review
		await Promise.all(
			reviewContent.multipleChoiceQuestions.map((q, index) =>
				db
					.insertInto("questions")
					.values({
						evalId: reviewEvaluation.id,
						loId: null,
						text: q.text,
						type: "multiple_choice",
						options: sql`(${JSON.stringify(q.options)})::jsonb`,
						correctOption: q.correctOption,
						num: index + 1,
					})
					.execute(),
			),
		);

		log(
			"Completed chapter review generation for chapterId",
			chapterId,
			"evalId",
			reviewEvaluation.id,
		);
	} catch (error) {
		notifyBugsnag(
			`Error generating chapter review for chapterId ${chapterId}:`,
			toError(error),
		);
		throw error;
	}
};

export async function handleJob(job: unknown): Promise<void> {
	try {
		// Parse and validate the job data using our schema
		const parsedJob = QueueJobSchema.parse(job);

		// Use type guards for type-safe handling
		if (isFlashcardsJob(parsedJob.data)) {
			return await queryFlashcards(parsedJob.data);
		}
		if (isFeedbackJob(parsedJob.data)) {
			return await queryFeedback(parsedJob.data);
		}
		if (isEvaluationKnowledgeGapJob(parsedJob.data)) {
			return await handleEvaluationKnowledgeGapJob(parsedJob.data);
		}
		if (isChapterReviewJob(parsedJob.data)) {
			return await queryChapterReview(parsedJob.data);
		}
	} catch (error) {
		notifyBugsnag(
			`Error with job query: ${JSON.stringify(job)}`,
			toError(error),
		);
		throw error;
	}
}

/**
 * Find users who need AI summaries generated:
 * - Either don't have a summary OR have new events since last summary
 *   (uses a 2-second buffer to avoid edge cases with nearly simultaneous timestamps)
 * - No events in the last 30 minutes (session has ended)
 * - Has events in the last 24 hours (recently active)
 */
export async function findUsersNeedingSummaries(): Promise<
	{ userId: string; name: string; email: string; createdAt: Date }[]
> {
	const thirtyMinutesAgo = dayjs().subtract(30, "minutes").toDate();
	const twentyFourHoursAgo = dayjs().subtract(24, "hours").toDate();

	// Find users with recent activity (last 24h) but no activity in last 30 min
	const users = await db
		.selectFrom("analyticsEvents as ae")
		.innerJoin("users as u", "ae.userId", "u.id")
		.leftJoin("userEventSummaries as ues", "ae.userId", "ues.userId")
		.select([
			"ae.userId",
			"u.name",
			"u.email",
			"u.createdAt",
			sql<Date>`MAX(ae.created_at)`.as("latestEventAt"),
			"ues.lastEventAt as summaryLastEventAt",
		])
		// Pre-filter events to last 24h to enable index usage before GROUP BY
		.where("ae.createdAt", ">=", twentyFourHoursAgo)
		.where("u.isAnonymous", "=", false)
		.groupBy([
			"ae.userId",
			"u.name",
			"u.email",
			"u.createdAt",
			"ues.lastEventAt",
		])
		// Has events in last 24 hours
		.having(sql`MAX(ae.created_at)`, ">=", twentyFourHoursAgo)
		// No events in last 30 minutes (session ended)
		.having(sql`MAX(ae.created_at)`, "<", thirtyMinutesAgo)
		// Either no summary exists OR has new events since last summary
		.having(
			sql<boolean>`ues.last_event_at IS NULL OR MAX(ae.created_at) > ues.last_event_at + INTERVAL ${sql.lit(SUMMARY_STALENESS_BUFFER_INTERVAL)}`,
		)
		.execute();

	return users.map((u) => ({
		userId: u.userId,
		name: u.name,
		email: u.email,
		createdAt: u.createdAt,
	}));
}

/**
 * Generate and save AI summary for a single user
 */
export async function generateUserSummary(user: {
	userId: string;
	name: string;
	email: string;
	createdAt: Date;
}): Promise<void> {
	const { userId, name, email, createdAt } = user;

	log(`Generating AI summary for user ${userId} (${email})`);

	// Fetch events for this user
	const events = await db
		.selectFrom("analyticsEvents")
		.select(["eventType", "metadata", "createdAt"])
		.where("userId", "=", userId)
		.orderBy("createdAt", "desc")
		.limit(500)
		.execute();

	if (events.length === 0) {
		log(`No events found for user ${userId}, skipping summary`);
		return;
	}

	// Calculate metrics from events in a single pass for better performance
	const metrics = events.reduce(
		(acc, e) => {
			switch (e.eventType) {
				case "lesson_started":
					acc.lessonsStarted += 1;
					break;
				case "lesson_completed":
					acc.lessonsCompleted += 1;
					break;
				case "chapter_completed":
					acc.chaptersCompleted += 1;
					break;
				case "title_started":
					acc.titlesStarted += 1;
					break;
				case "title_completed":
					acc.titlesCompleted += 1;
					break;
				case "paywall_displayed":
					acc.paywallViews += 1;
					break;
				case "paywall_subscribe_clicked":
					acc.subscribeClicks += 1;
					break;
				case "paywall_purchase_clicked":
					acc.purchaseClicks += 1;
					break;
			}
			return acc;
		},
		{
			totalEvents: events.length,
			lessonsStarted: 0,
			lessonsCompleted: 0,
			chaptersCompleted: 0,
			titlesStarted: 0,
			titlesCompleted: 0,
			paywallViews: 0,
			subscribeClicks: 0,
			purchaseClicks: 0,
		},
	);

	// Create timeline of recent events (limit to 30 most recent)
	const recentEvents = events.slice(0, 30);
	const eventTimeline = recentEvents
		.map((e) => {
			const date = dayjs(e.createdAt).format("MMM D, HH:mm");
			const meta = (e.metadata ?? {}) as Record<string, unknown>;
			let details = "";
			if (meta.titleName) details += ` (${meta.titleName})`;
			if (meta.loName) details += ` - ${meta.loName}`;
			return `- ${date}: ${getEventTypeLabel(e.eventType)}${details}`;
		})
		.join("\n");

	// Generate summary using LLM
	const result = await operations.parse.userEventSummary({
		userName: name || "Unknown",
		userEmail: email || "Unknown",
		registrationDate: createdAt
			? dayjs(createdAt).format("MMM D, YYYY")
			: "Unknown",
		totalEvents: String(metrics.totalEvents),
		lessonsStarted: String(metrics.lessonsStarted),
		lessonsCompleted: String(metrics.lessonsCompleted),
		chaptersCompleted: String(metrics.chaptersCompleted),
		titlesStarted: String(metrics.titlesStarted),
		titlesCompleted: String(metrics.titlesCompleted),
		paywallViews: String(metrics.paywallViews),
		subscribeClicks: String(metrics.subscribeClicks),
		purchaseClicks: String(metrics.purchaseClicks),
		eventTimeline,
	});

	// Get the latest event timestamp
	const latestEventAt = new Date(events[0].createdAt);

	// Save to database (upsert)
	await db
		.insertInto("userEventSummaries")
		.values({
			userId,
			summary: result.summary,
			funnelStage: result.funnelStage,
			engagementLevel: result.engagementLevel,
			lastEventAt: latestEventAt,
			updatedAt: new Date(),
		})
		.onConflict((oc) =>
			oc.column("userId").doUpdateSet({
				summary: result.summary,
				funnelStage: result.funnelStage,
				engagementLevel: result.engagementLevel,
				lastEventAt: latestEventAt,
				updatedAt: new Date(),
			}),
		)
		.execute();

	log(
		`Generated summary for user ${userId}: ${result.funnelStage}, ${result.engagementLevel} engagement`,
	);
}

/**
 * Process all users needing summaries
 * Returns the count of successfully processed users and failures
 */
export async function processUserEventSummaries(): Promise<{
	processed: number;
	failed: number;
}> {
	let processed = 0;
	let failed = 0;

	try {
		const users = await findUsersNeedingSummaries();

		if (users.length === 0) {
			log("No users need AI summaries at this time");
			return { processed: 0, failed: 0 };
		}

		log(`Found ${users.length} users needing AI summaries`);

		for (const user of users) {
			try {
				await generateUserSummary(user);
				processed++;
			} catch (error) {
				failed++;
				logError(
					`Failed to generate summary for user ${user.userId}:`,
					toError(error),
				);
				// Continue with next user
			}
		}

		log(
			`Completed processing user summaries: ${processed} succeeded, ${failed} failed`,
		);
		return { processed, failed };
	} catch (error) {
		logError("Error in processUserEventSummaries:", toError(error));
		return { processed, failed };
	}
}

// Lock to prevent overlapping scheduler executions
let isSchedulerRunning = false;

/**
 * Start the scheduled summary generation loop
 * Runs every 10 minutes, with protection against overlapping executions
 */
async function startSummaryScheduler(): Promise<void> {
	const INTERVAL_MS = 10 * 60 * 1000; // 10 minutes

	log("Starting user event summary scheduler (every 10 minutes)");

	// Run immediately on startup
	await processUserEventSummaries();

	// Then run periodically with lock protection
	setInterval(() => {
		if (isSchedulerRunning) {
			log(
				"Skipping scheduled summary generation - previous run still in progress",
			);
			return;
		}

		isSchedulerRunning = true;
		processUserEventSummaries()
			.catch((error) => {
				logError(
					"Error in scheduled processUserEventSummaries:",
					toError(error),
				);
			})
			.finally(() => {
				isSchedulerRunning = false;
			});
	}, INTERVAL_MS);
}

async function startWorker() {
	process.on("SIGINT", () => {
		log("Worker shutting down gracefully...");
		process.exit(0);
	});
	process.on("SIGTERM", () => {
		log("Worker shutting down gracefully...");
		process.exit(0);
	});

	// Run migrations before starting worker
	try {
		await runMigrations();
	} catch (error) {
		notifyBugsnag("Migrations failed, worker cannot start:", toError(error));
		process.exit(1);
	}

	const boss = await getBoss();
	await boss.createQueue("llm-queue");
	const workers = Array.from({ length: 25 }, (_, i) =>
		boss.work("llm-queue", async (jobs) => {
			log(
				`Worker ${i + 1} processing job:`,
				jobs.map((j) => j.id),
			);
			return Promise.allSettled(jobs.map(handleJob));
		}),
	);
	log("LLM Queue Worker started successfully.");

	// Start the scheduled summary generator (await to catch startup errors)
	await startSummaryScheduler();

	// Start the scheduled price update job (every 6 hours)
	await startPriceUpdateScheduler();

	await Promise.all(workers);
	log("All workers are settled.");
	while (true) await new Promise((resolve) => setTimeout(resolve, 10000));
}

if (import.meta.main) {
	try {
		startBugsnag();
		await startWorker();
		process.exit(0);
	} catch (error) {
		logError("Fatal error:", toError(error));
		process.exit(1);
	}
}
