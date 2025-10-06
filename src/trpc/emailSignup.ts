import { getRequestHeaders } from "@tanstack/react-start/server";
import z from "zod";
import { notifyBugsnag } from "../../postgres/utils";
import db from "../lib/db/db";
import { createTRPCRouter, publicProcedure } from "./init";

export const emailSignupRouter = createTRPCRouter({
	signup: publicProcedure
		.input(
			z.object({
				email: z.string().email("Please enter a valid email address"),
				source: z.string().optional().default("website"),
			}),
		)
		.mutation(async ({ input }) => {
			const headers = getRequestHeaders();
			const ipAddress =
				headers["x-forwarded-for"] || headers["x-real-ip"] || "unknown";
			const userAgent = headers["user-agent"] || "unknown";

			try {
				await db
					.insertInto("emailSignups")
					.values({
						email: input.email,
						source: input.source,
						ipAddress:
							typeof ipAddress === "string"
								? ipAddress
								: ipAddress?.[0] || "unknown",
						userAgent: typeof userAgent === "string" ? userAgent : "unknown",
					})
					.execute();

				return { success: true, message: "Email signup successful!" };
			} catch (error) {
				// Handle unique constraint violation (duplicate email)
				if (
					error.code === "23505" &&
					error.constraint === "email_signups_email_key"
				) {
					return { success: true, message: "You're already signed up!" };
				}

				notifyBugsnag("Email signup error:", error);
				throw new Error("Failed to sign up. Please try again.");
			}
		}),

	getSignups: publicProcedure
		.input(
			z.object({
				limit: z.number().min(1).max(100).default(50),
				offset: z.number().min(0).default(0),
			}),
		)
		.query(async ({ input }) => {
			const signups = await db
				.selectFrom("emailSignups")
				.select(["id", "email", "createdAt", "source"])
				.orderBy("createdAt", "desc")
				.limit(input.limit)
				.offset(input.offset)
				.execute();

			const total = await db
				.selectFrom("emailSignups")
				.select((eb) => eb.fn.count<number>("id").as("count"))
				.executeTakeFirst();

			return {
				signups,
				total: Number(total?.count || 0),
			};
		}),
});
