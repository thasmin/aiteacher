import { TRPCError } from "@trpc/server";
import * as z from "zod/v4";
import { checkZoneAccess } from "../lib/db/access";
import db from "../lib/db/db";
import { authedProcedure } from "./common";
import { createTRPCRouter } from "./init";

export const zonesRouter = createTRPCRouter({
	// List zones for a title with ALU counts and completion status
	byTitle: authedProcedure
		.input(z.object({ titleSlug: z.string() }))
		.query(async ({ ctx: { session }, input: { titleSlug } }) => {
			const title = await db
				.selectFrom("titles")
				.select(["id", "name", "slug", "contentModel", "price", "currency"])
				.where("slug", "=", titleSlug)
				.executeTakeFirst();

			if (!title) {
				throw new TRPCError({ code: "NOT_FOUND", message: "Title not found" });
			}

			if (title.contentModel !== "alu") {
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: "This title uses the legacy content model",
				});
			}

			// Check if user has purchased this title
			const hasTitleAccess =
				session.role === "admin" ||
				!!(await db
					.selectFrom("titlePurchases")
					.select("id")
					.where("userId", "=", session.userId)
					.where("titleId", "=", title.id)
					.where("status", "=", "complete")
					.executeTakeFirst());

			const zones = await db
				.selectFrom("zones as z")
				.leftJoin("alus as a", "a.zoneId", "z.id")
				.leftJoin("aluSessions as s", (join) =>
					join
						.onRef("s.aluId", "=", "a.id")
						.on("s.userId", "=", session.userId)
						.on("s.completedAt", "is not", null),
				)
				.select([
					"z.id",
					"z.num",
					"z.name",
					"z.slug",
					"z.description",
					(eb) => eb.fn.count<number>("a.id").distinct().as("aluCount"),
					(eb) => eb.fn.count<number>("s.id").as("completedAluCount"),
				])
				.where("z.titleId", "=", title.id)
				.groupBy(["z.id", "z.num", "z.name", "z.slug", "z.description"])
				.orderBy("z.num")
				.execute();

			return {
				title: {
					id: title.id,
					name: title.name,
					slug: title.slug,
					price: title.price,
					currency: title.currency,
				},
				hasTitleAccess,
				zones: zones.map((z) => ({
					id: z.id,
					num: z.num,
					name: z.name,
					slug: z.slug,
					description: z.description,
					aluCount: Number(z.aluCount),
					completedAluCount: Number(z.completedAluCount),
					isComplete:
						Number(z.aluCount) > 0 &&
						Number(z.completedAluCount) === Number(z.aluCount),
					// Zone 1 is always free, zones 2+ require purchase
					isLocked: z.num > 1 && !hasTitleAccess,
				})),
			};
		}),

	// Get zone detail with ALUs and completion status
	detail: authedProcedure
		.input(z.object({ titleSlug: z.string(), zoneSlug: z.string() }))
		.query(async ({ ctx: { session }, input: { titleSlug, zoneSlug } }) => {
			const zone = await db
				.selectFrom("zones as z")
				.innerJoin("titles as t", "z.titleId", "t.id")
				.select([
					"z.id",
					"z.num",
					"z.name",
					"z.slug",
					"z.description",
					"t.id as titleId",
					"t.name as titleName",
					"t.slug as titleSlug",
					"t.price as titlePrice",
					"t.currency as titleCurrency",
				])
				.where("t.slug", "=", titleSlug)
				.where("z.slug", "=", zoneSlug)
				.executeTakeFirst();

			if (!zone) {
				throw new TRPCError({ code: "NOT_FOUND", message: "Zone not found" });
			}

			// Check access to this zone
			const accessResult = await checkZoneAccess(
				session.userId,
				session.role,
				zone.titleId,
				zone.num,
			);

			if (!accessResult.hasAccess) {
				throw new TRPCError({
					code: "FORBIDDEN",
					message: "Purchase required to access this zone",
					cause: {
						titleId: zone.titleId,
						titleName: zone.titleName,
						titleSlug: zone.titleSlug,
						price: zone.titlePrice,
						currency: zone.titleCurrency,
					},
				});
			}

			const alus = await db
				.selectFrom("alus as a")
				.leftJoin("aluSessions as s", (join) =>
					join
						.onRef("s.aluId", "=", "a.id")
						.on("s.userId", "=", session.userId),
				)
				.select([
					"a.id",
					"a.num",
					"a.name",
					"a.slug",
					"s.completedAt",
					"s.startedAt",
				])
				.where("a.zoneId", "=", zone.id)
				.orderBy("a.num")
				.execute();

			return {
				zone: {
					id: zone.id,
					num: zone.num,
					name: zone.name,
					slug: zone.slug,
					description: zone.description,
				},
				title: {
					id: zone.titleId,
					name: zone.titleName,
					slug: zone.titleSlug,
					price: zone.titlePrice,
					currency: zone.titleCurrency,
				},
				alus: alus.map((a) => ({
					id: a.id,
					num: a.num,
					name: a.name,
					slug: a.slug,
					isStarted: a.startedAt !== null,
					isComplete: a.completedAt !== null,
				})),
			};
		}),

	// Get next zone in sequence
	nextZone: authedProcedure
		.input(z.object({ titleSlug: z.string(), currentZoneSlug: z.string() }))
		.query(async ({ input: { titleSlug, currentZoneSlug } }) => {
			const currentZone = await db
				.selectFrom("zones as z")
				.innerJoin("titles as t", "z.titleId", "t.id")
				.select(["z.num", "t.id as titleId"])
				.where("t.slug", "=", titleSlug)
				.where("z.slug", "=", currentZoneSlug)
				.executeTakeFirst();

			if (!currentZone) return null;

			const nextZone = await db
				.selectFrom("zones")
				.select(["slug", "name", "num"])
				.where("titleId", "=", currentZone.titleId)
				.where("num", ">", currentZone.num)
				.orderBy("num")
				.limit(1)
				.executeTakeFirst();

			return nextZone || null;
		}),
});
