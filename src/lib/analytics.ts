import { sql } from "kysely";
import { Resend } from "resend";
import { notifyBugsnag } from "../../postgres/utils";
import db from "./db/db";

const resend = new Resend(process.env.RESEND_API_KEY || "re_test_dummy_key");

export type AnalyticsEventType =
	| "chapter_completed"
	| "title_started"
	| "title_completed"
	| "lesson_started"
	| "lesson_completed"
	| "personalized_lesson_generated"
	| "flashcards_viewed"
	| "user_registered";

export interface AnalyticsEventMetadata {
	chapterId?: number;
	titleId?: number;
	loId?: number;
	evalId?: number;
	score?: number;
	email?: string;
	name?: string;
	isPersonalized?: boolean;
	flashcardCount?: number;
	[key: string]: unknown;
}

interface AnalyticsTrigger {
	name: string;
	eventType: AnalyticsEventType;
	actionType: "send_email";
	conditions?: {
		first_time?: boolean;
	};
	config: {
		template: string;
		subject: string;
	};
}

// Define triggers in code
const ANALYTICS_TRIGGERS: AnalyticsTrigger[] = [
	{
		name: "first_chapter_completion_email",
		eventType: "chapter_completed",
		actionType: "send_email",
		conditions: { first_time: true },
		config: {
			template: "first_chapter_completion",
			subject: "Congratulations on completing your first chapter!",
		},
	},
];

export async function trackAnalytics(
	eventType: AnalyticsEventType,
	userId: string,
	metadata: AnalyticsEventMetadata = {},
): Promise<void> {
	try {
		const event = await db
			.insertInto("analyticsEvents")
			.values({
				eventType,
				userId,
				metadata: sql`${JSON.stringify(metadata)}::jsonb`,
			})
			.returning("id")
			.executeTakeFirstOrThrow();

		processEvent(event.id).catch((error) => {
			notifyBugsnag("Error processing analytics event", error);
		});
	} catch (error) {
		notifyBugsnag("Error tracking analytics event", error);
	}
}

async function processEvent(eventId: number): Promise<void> {
	const event = await db
		.selectFrom("analyticsEvents")
		.selectAll()
		.where("id", "=", eventId)
		.executeTakeFirstOrThrow();

	// Get triggers that match this event type
	const matchingTriggers = ANALYTICS_TRIGGERS.filter(
		(t) => t.eventType === event.eventType,
	);

	for (const trigger of matchingTriggers) {
		try {
			const shouldTrigger = await evaluateConditions(trigger.conditions, event);

			if (shouldTrigger) {
				await executeAction(event, trigger.actionType, trigger.config);
			}
		} catch (error) {
			notifyBugsnag(
				`Error processing trigger ${trigger.name} for event ${eventId}`,
				error,
			);
		}
	}

	await db
		.updateTable("analyticsEvents")
		.set({ processed: true })
		.where("id", "=", eventId)
		.execute();
}

async function evaluateConditions(
	conditions: AnalyticsTrigger["conditions"],
	event: {
		eventType: string;
		userId: string;
		metadata: unknown;
	},
): Promise<boolean> {
	if (!conditions) return true;

	if (conditions.first_time === true) {
		const metadata = event.metadata as AnalyticsEventMetadata;
		if (event.eventType === "chapter_completed" && metadata.chapterId) {
			const previousCompletions = await db
				.selectFrom("evaluations")
				.innerJoin(
					"learningObjectives",
					"evaluations.loId",
					"learningObjectives.id",
				)
				.innerJoin("chapters", "learningObjectives.chapterId", "chapters.id")
				.select("evaluations.id")
				.where("evaluations.userId", "=", event.userId)
				.where("evaluations.gradedAt", "is not", null)
				.where("chapters.id", "!=", metadata.chapterId)
				.limit(1)
				.execute();

			return previousCompletions.length === 0;
		}
	}

	return true;
}

async function executeAction(
	event: {
		eventType: string;
		userId: string;
		metadata: unknown;
	},
	actionType: AnalyticsTrigger["actionType"],
	config: AnalyticsTrigger["config"],
): Promise<void> {
	if (actionType === "send_email") {
		await sendAnalyticsEmail(event, config);
	}
}

async function sendAnalyticsEmail(
	event: {
		eventType: string;
		userId: string;
		metadata: unknown;
	},
	config: AnalyticsTrigger["config"],
): Promise<void> {
	const user = await db
		.selectFrom("users")
		.select(["email", "name"])
		.where("id", "=", event.userId)
		.executeTakeFirst();

	if (!user?.email) {
		throw new Error("User email not found");
	}

	const { template, subject } = config;

	let emailHtml = "";
	let emailText = "";

	if (template === "first_chapter_completion") {
		const metadata = event.metadata as AnalyticsEventMetadata;
		const chapterInfo = metadata.chapterId
			? await db
					.selectFrom("chapters")
					.innerJoin("titles", "chapters.titleId", "titles.id")
					.select(["chapters.name as chapterName", "titles.name as titleName"])
					.where("chapters.id", "=", metadata.chapterId)
					.executeTakeFirst()
			: null;

		emailHtml = generateFirstChapterCompletionEmail(
			user.name,
			chapterInfo?.titleName || "your course",
			chapterInfo?.chapterName || "the chapter",
		);
		emailText = generateFirstChapterCompletionEmailText(
			user.name,
			chapterInfo?.titleName || "your course",
			chapterInfo?.chapterName || "the chapter",
		);
	}

	const sendResult = await resend.emails.send({
		from: '"Knowledge Gap Guide" <hello@transactional.knowledgegap.guide>',
		to: user.email,
		subject,
		html: emailHtml,
		text: emailText,
	});

	if (sendResult.error) {
		throw new Error(`Failed to send email: ${sendResult.error.message}`);
	}
}

function generateFirstChapterCompletionEmail(
	userName: string,
	titleName: string,
	chapterName: string,
): string {
	return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Congratulations on Your First Chapter!</title>
  <style>
    body {
      font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
      line-height: 1.6;
      color: #333;
      max-width: 600px;
      margin: 0 auto;
      padding: 20px;
      background-color: #f8f9fa;
    }
    .email-container {
      background-color: #ffffff;
      border: 3px solid #91C7AD;
      border-radius: 24px;
      overflow: hidden;
      box-shadow: 0 10px 25px rgba(0, 0, 0, 0.1);
    }
    .inner-container {
      background-color: #ffffff;
      margin: 6px;
      border-radius: 18px;
      overflow: hidden;
    }
    .header {
      background-color: #91C7AD;
      color: white;
      padding: 30px 20px;
      text-align: center;
    }
    .header h1 {
      margin: 0;
      font-size: 28px;
      font-weight: bold;
    }
    .content {
      padding: 30px 25px;
      background-color: #ffffff;
    }
    .content p {
      margin: 0 0 16px 0;
      font-size: 16px;
      color: #374151;
    }
    .celebration {
      background-color: #f0fdf4;
      border: 2px solid #91C7AD;
      border-radius: 12px;
      padding: 20px;
      margin: 24px 0;
      text-align: center;
    }
    .celebration h2 {
      color: #166534;
      margin: 0 0 12px 0;
      font-size: 24px;
    }
    .button {
      display: inline-block;
      background-color: #71BBD1;
      color: white !important;
      text-decoration: none;
      padding: 14px 32px;
      border-radius: 25px;
      margin: 24px auto;
      font-weight: 600;
      font-size: 16px;
      text-align: center;
    }
    .button:hover {
      background-color: #5aa3b8;
    }
    .button-container {
      text-align: center;
    }
    .footer {
      background-color: #f9fafb;
      padding: 20px;
      text-align: center;
      font-size: 14px;
      color: #6b7280;
      border-top: 1px solid #e5e7eb;
    }
    .footer p {
      margin: 4px 0;
    }
    @media only screen and (max-width: 480px) {
      body {
        padding: 10px;
      }
      .header {
        padding: 20px 15px;
      }
      .header h1 {
        font-size: 24px;
      }
      .content {
        padding: 20px 15px;
      }
      .button {
        padding: 12px 24px;
        font-size: 15px;
      }
    }
  </style>
</head>
<body>
  <div class="email-container">
    <div class="inner-container">
      <div class="header">
        <h1>🎉 Congratulations!</h1>
      </div>
      <div class="content">
        <p>Hi ${userName},</p>
        <div class="celebration">
          <h2>You completed your first chapter!</h2>
          <p style="font-size: 18px; color: #166534; margin: 0;">"${chapterName}" in ${titleName}</p>
        </div>
        <p>This is an amazing first step in your learning journey! You've demonstrated dedication and commitment to mastering new skills.</p>
        <p>Keep up the great work! Each chapter you complete brings you closer to your goals.</p>
        <div class="button-container">
          <a href="${process.env.WEBSITE_URL || "https://knowledgegap.guide"}" class="button">Continue Learning</a>
        </div>
        <p>We're here to support you every step of the way.</p>
      </div>
      <div class="footer">
        <p>© ${new Date().getFullYear()} Axelby. All rights reserved.</p>
        <p>This is an automated message, please do not reply to this email.</p>
      </div>
    </div>
  </div>
</body>
</html>`;
}

function generateFirstChapterCompletionEmailText(
	userName: string,
	titleName: string,
	chapterName: string,
): string {
	return `Congratulations ${userName}!

You completed your first chapter: "${chapterName}" in ${titleName}

This is an amazing first step in your learning journey! You've demonstrated dedication and commitment to mastering new skills.

Keep up the great work! Each chapter you complete brings you closer to your goals.

Continue Learning: ${process.env.WEBSITE_URL || "https://knowledgegap.guide"}

We're here to support you every step of the way.

© ${new Date().getFullYear()} Axelby. All rights reserved.
This is an automated message, please do not reply to this email.`;
}
