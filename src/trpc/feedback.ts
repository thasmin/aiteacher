import { getRequestHeaders } from "@tanstack/react-start/server";
import { TRPCError } from "@trpc/server";
import dayjs from "dayjs";
import { Resend } from "resend";
import * as z from "zod/v4";
import { notifyBugsnag } from "../../postgres/utils";
import db from "../lib/db/db";
import { toError } from "../lib/errors";
import { authedProcedure } from "./common";
import { createTRPCRouter } from "./init";

const resend = new Resend(process.env.RESEND_API_KEY || "re_test_dummy_key");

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
				const sendResult = await resend.emails.send({
					from: '"Knowledge Gap Guide Feedback" <hello@transactional.knowledgegap.guide>',
					to: "dan@knowledgegap.guide",
					subject: "User Feedback from Knowledge Gap Guide",
					html: `
						<div style="font-family: 'Segoe UI', sans-serif; max-width: 600px; margin: 0 auto;">
							<div style="background-color: #71BBD1; color: white; padding: 20px; border-radius: 8px 8px 0 0;">
								<h1 style="margin: 0; font-size: 24px;">New User Feedback</h1>
							</div>
							<div style="background-color: #ffffff; padding: 20px; border: 1px solid #e5e7eb; border-radius: 0 0 8px 8px;">
								<h2 style="color: #374151; margin-top: 0;">Feedback Message:</h2>
								<div style="background-color: #f9fafb; padding: 16px; border-radius: 6px; margin: 16px 0; white-space: pre-wrap;">${input.message}</div>
								
								<h3 style="color: #6b7280; font-size: 14px; margin-bottom: 8px;">User Information:</h3>
								<div style="background-color: #e0f2fe; padding: 12px; border-radius: 6px; font-size: 12px; color: #6b7280;">
									<p><strong>User ID:</strong> ${session.userId}</p>
									<p><strong>Name:</strong> ${session.name}</p>
									<p><strong>Email:</strong> ${session.email}</p>
								</div>

								<h3 style="color: #6b7280; font-size: 14px; margin-bottom: 8px;">Technical Details:</h3>
								<div style="background-color: #f3f4f6; padding: 12px; border-radius: 6px; font-size: 12px; color: #6b7280;">
									<p><strong>IP Address:</strong> ${typeof ipAddress === "string" ? ipAddress : ipAddress?.[0] || "unknown"}</p>
									<p><strong>User Agent:</strong> ${typeof userAgent === "string" ? userAgent : "unknown"}</p>
									<p><strong>Timestamp:</strong> ${new Date().toISOString()}</p>
								</div>
							</div>
						</div>
					`,
					text: `New User Feedback from Knowledge Gap Guide

Feedback Message:
${input.message}

User Information:
User ID: ${session.userId}
Name: ${session.name}
Email: ${session.email}

Technical Details:
IP Address: ${typeof ipAddress === "string" ? ipAddress : ipAddress?.[0] || "unknown"}
User Agent: ${typeof userAgent === "string" ? userAgent : "unknown"}
Timestamp: ${new Date().toISOString()}`,
				});

				if (sendResult.error) {
					notifyBugsnag("Error sending feedback email", sendResult.error);
					throw new Error("Failed to send feedback. Please try again.");
				}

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
