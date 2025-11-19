import { getRequestHeaders } from "@tanstack/react-start/server";
import { TRPCError } from "@trpc/server";
import dayjs from "dayjs";
import * as z from "zod/v4";
import { notifyBugsnag } from "../../postgres/utils";
import db from "../lib/db/db";
import { toError } from "../lib/errors";
import { sendLoopsTransactionalEmail } from "../lib/loops";
import { authedProcedure } from "./common";
import { createTRPCRouter } from "./init";

export const feedbackRouter = createTRPCRouter({
	sendFeedback: authedProcedure
		.input(
			z.object({
				message: z
					.string()
					.min(1, "Message is required")
					.max(1000, "Message must be less than 1000 characters"),
			}),
		)
		.mutation(async ({ input, ctx }) => {
			if (ctx.session.isAnonymous) {
				throw new TRPCError({
					code: "FORBIDDEN",
					message:
						"Anonymous users cannot send feedback. Please create an account to send feedback.",
				});
			}

			const headers = getRequestHeaders() as unknown as Record<
				string,
				string | undefined
			>;
			const ipAddress =
				headers["x-forwarded-for"] || headers["x-real-ip"] || "unknown";
			const userAgent = headers["user-agent"] || "unknown";
			const session = ctx.session;

			// Rate limiting: 1 feedback per minute per user (not IP)
			const RATE_LIMIT_MINUTES = 1;
			const lastRequests = await db
				.selectFrom("magicLinkRequests")
				.select(["id", "createdAt"])
				.where("email", "=", `feedback@user:${session.userId}`) // User-specific feedback tracking
				.where(
					"createdAt",
					">",
					dayjs().subtract(RATE_LIMIT_MINUTES, "minute").toDate(),
				)
				.orderBy("createdAt", "desc")
				.limit(1)
				.execute();

			if (lastRequests.length > 0) {
				const elapsedSeconds = dayjs().diff(
					lastRequests[0].createdAt,
					"second",
				);
				const remainingSeconds = Math.max(1, 60 - elapsedSeconds);
				throw new TRPCError({
					code: "TOO_MANY_REQUESTS",
					message: `Please wait ${remainingSeconds} seconds before sending another feedback.`,
				});
			}

			try {
				const templateId = process.env.LOOPS_FEEDBACK_TEMPLATE_ID;
				if (!templateId) {
					throw new Error(
						"LOOPS_FEEDBACK_TEMPLATE_ID environment variable is not set",
					);
				}

				await sendLoopsTransactionalEmail({
					email: "dan@knowledgegap.guide",
					transactionalId: templateId,
					dataVariables: {
						feedbackMessage: input.message,
						userId: session.userId,
						userName: session.name || "Unknown",
						userEmail: session.email || "Unknown",
						ipAddress:
							typeof ipAddress === "string"
								? ipAddress
								: ipAddress?.[0] || "unknown",
						userAgent: typeof userAgent === "string" ? userAgent : "unknown",
						timestamp: new Date().toISOString(),
					},
				});

				// Track the feedback request for user-based rate limiting
				await db
					.insertInto("magicLinkRequests")
					.values({
						email: `feedback@user:${session.userId}`, // User-specific feedback tracking
						ipAddress:
							typeof ipAddress === "string"
								? ipAddress
								: ipAddress?.[0] || "unknown",
					})
					.execute();

				return { success: true, message: "Feedback sent successfully!" };
			} catch (error) {
				notifyBugsnag("Feedback email error", toError(error));
				throw new Error("Failed to send feedback. Please try again.");
			}
		}),
});
