import { TRPCError } from "@trpc/server";
import { getRequestHeaders } from "@tanstack/react-start/server";
import * as z from "zod/v4";
import { auth } from "../lib/auth";
import db from "../lib/db/db";
import { getStripeClient, getTitleCheckoutUrl } from "../lib/stripe";
import { authedProcedure } from "./common";
import { createTRPCRouter, publicProcedure } from "./init";

async function getAllTitles() {
	return db
		.selectFrom("titles")
		.select(["id", "name", "slug", "color", "contentModel"])
		.orderBy("ord")
		.execute();
}

async function getTitle(slug: string) {
	return db
		.selectFrom("titles")
		.select([
			"id",
			"slug",
			"name",
			"ord",
			"color",
			"tags",
			"price",
			"currency",
			"stripeProductId",
			"contentModel",
		])
		.where("slug", "=", slug)
		.executeTakeFirst();
}

interface TitleWithZones {
	id: number;
	slug: string;
	name: string;
	color: string;
	tags: string[];
	zones: { id: number; name: string; num: number; slug: string }[];
	purchaseStatus?: {
		purchased: boolean;
		subscription: boolean;
		price?: number;
		currency?: string;
	};
}

async function listWithZones() {
	// Get ALU titles with zones (only zones that have complete ALUs)
	const zonesData = await db
		.selectFrom("titles as t")
		.innerJoin("zones as z", "t.id", "z.titleId")
		.innerJoin("alus as a", (join) =>
			join.onRef("a.zoneId", "=", "z.id").on("a.scenario", "is not", null),
		)
		.select([
			"t.id",
			"t.slug",
			"t.name",
			"t.color",
			"t.tags",
			"t.ord",
			"z.id as zoneId",
			"z.name as zoneName",
			"z.num as zoneNum",
			"z.slug as zoneSlug",
		])
		.groupBy([
			"t.id",
			"t.slug",
			"t.name",
			"t.color",
			"t.tags",
			"t.ord",
			"z.id",
			"z.name",
			"z.num",
			"z.slug",
		])
		.orderBy("t.ord")
		.orderBy("z.num")
		.execute();

	// Aggregate titles with zones
	const titles = zonesData.reduce<TitleWithZones[]>((acc, z) => {
		const zone = {
			id: z.zoneId,
			name: z.zoneName,
			num: z.zoneNum,
			slug: z.zoneSlug,
		};
		const title = acc.find((title) => title.id === z.id);
		if (!title) {
			acc.push({
				id: z.id,
				slug: z.slug,
				name: z.name,
				color: z.color,
				tags: z.tags,
				zones: [zone],
			});
		} else if (
			!title.zones.find((existingZone) => existingZone.id === zone.id)
		) {
			title.zones.push(zone);
		}
		return acc;
	}, []);

	return titles;
}

async function getZonesForUser(titleSlug: string, userId: string) {
	const zones = await db
		.selectFrom("zones as z")
		.innerJoin("titles as t", "z.titleId", "t.id")
		.leftJoin("alus as a", (join) =>
			join.onRef("a.zoneId", "=", "z.id").on("a.scenario", "is not", null),
		)
		.leftJoin("aluSessions as s", (join) =>
			join.onRef("s.aluId", "=", "a.id").on("s.userId", "=", userId),
		)
		.where("t.slug", "=", titleSlug)
		.select([
			"z.id",
			"z.slug",
			"z.name",
			"z.num",
			"z.description",
			"t.slug as titleSlug",
			"a.id as aluId",
			"a.name as aluName",
			"a.slug as aluSlug",
			"s.completedAt",
		])
		.orderBy("z.num")
		.orderBy("a.num")
		.execute();

	// Group ALUs by zone
	type ZoneResult = {
		id: number;
		slug: string;
		name: string;
		num: number;
		description: string;
		titleSlug: string;
		alus: {
			id: number;
			name: string;
			slug: string;
			isCompleted: boolean;
		}[];
	};

	const zoneMap = new Map<number, ZoneResult>();
	for (const row of zones) {
		if (!zoneMap.has(row.id)) {
			zoneMap.set(row.id, {
				id: row.id,
				slug: row.slug,
				name: row.name,
				num: row.num,
				description: row.description,
				titleSlug: row.titleSlug,
				alus: [],
			});
		}
		const zone = zoneMap.get(row.id);
		if (zone && row.aluId && row.aluName && row.aluSlug) {
			zone.alus.push({
				id: row.aluId,
				name: row.aluName,
				slug: row.aluSlug,
				isCompleted: row.completedAt !== null,
			});
		}
	}

	return Array.from(zoneMap.values());
}

async function getZonesForAnonymous(titleSlug: string) {
	const zones = await db
		.selectFrom("zones as z")
		.innerJoin("titles as t", "z.titleId", "t.id")
		.leftJoin("alus as a", (join) =>
			join.onRef("a.zoneId", "=", "z.id").on("a.scenario", "is not", null),
		)
		.where("t.slug", "=", titleSlug)
		.select([
			"z.id",
			"z.slug",
			"z.name",
			"z.num",
			"z.description",
			"t.slug as titleSlug",
			"a.id as aluId",
			"a.name as aluName",
			"a.slug as aluSlug",
		])
		.orderBy("z.num")
		.orderBy("a.num")
		.execute();

	// Group ALUs by zone
	type ZoneResult = {
		id: number;
		slug: string;
		name: string;
		num: number;
		description: string;
		titleSlug: string;
		alus: {
			id: number;
			name: string;
			slug: string;
			isCompleted: boolean;
		}[];
	};

	const zoneMap = new Map<number, ZoneResult>();
	for (const row of zones) {
		if (!zoneMap.has(row.id)) {
			zoneMap.set(row.id, {
				id: row.id,
				slug: row.slug,
				name: row.name,
				num: row.num,
				description: row.description,
				titleSlug: row.titleSlug,
				alus: [],
			});
		}
		const zone = zoneMap.get(row.id);
		if (zone && row.aluId && row.aluName && row.aluSlug) {
			zone.alus.push({
				id: row.aluId,
				name: row.aluName,
				slug: row.aluSlug,
				isCompleted: false,
			});
		}
	}

	return Array.from(zoneMap.values());
}

export const titlesRouter = createTRPCRouter({
	list: publicProcedure.query(getAllTitles),
	listWithZones: publicProcedure.query(listWithZones),
	bySlug: publicProcedure
		.input(z.object({ slug: z.string() }))
		.query(async ({ input: { slug } }) => {
			const title = await getTitle(slug);
			if (!title) throw new TRPCError({ code: "NOT_FOUND" });
			return title;
		}),
	zones: publicProcedure
		.input(z.object({ slug: z.string() }))
		.query(async ({ input: { slug } }) => {
			const session = await auth.api.getSession({
				headers: getRequestHeaders() as unknown as Headers,
			});
			if (!session) return getZonesForAnonymous(slug);
			return getZonesForUser(slug, session.user.id);
		}),
	syncStripePrice: authedProcedure
		.input(z.object({ slug: z.string() }))
		.mutation(async ({ ctx: { session }, input: { slug } }) => {
			if (session.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });

			const title = await db
				.selectFrom("titles")
				.select(["id", "name", "stripeProductId", "price", "currency"])
				.where("slug", "=", slug)
				.executeTakeFirst();

			if (!title) throw new TRPCError({ code: "NOT_FOUND" });
			if (!title.stripeProductId)
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: "No Stripe product ID set for this title",
				});

			const stripe = getStripeClient();
			if (!stripe)
				throw new TRPCError({
					code: "INTERNAL_SERVER_ERROR",
					message: "Failed to initialize Stripe client",
				});

			const prices = await stripe.prices.list({
				product: title.stripeProductId,
				active: true,
				type: "one_time",
			});

			if (prices.data.length === 0)
				throw new TRPCError({
					code: "NOT_FOUND",
					message: "No active one-time price found for this Stripe product",
				});

			const price = prices.data[0];
			if (!price.unit_amount || !price.currency)
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: "Invalid price data from Stripe",
				});

			await db
				.updateTable("titles")
				.set({
					price: price.unit_amount,
					currency: price.currency,
				})
				.where("id", "=", title.id)
				.execute();

			return {
				success: true,
				oldPrice: title.price,
				newPrice: price.unit_amount,
				currency: price.currency,
			};
		}),
	updatePrice: authedProcedure
		.input(
			z.object({
				slug: z.string(),
				price: z.number().int().positive(),
				currency: z.string().length(3),
			}),
		)
		.mutation(
			async ({ ctx: { session }, input: { slug, price, currency } }) => {
				if (session.role !== "admin")
					throw new TRPCError({ code: "FORBIDDEN" });

				const title = await db
					.selectFrom("titles")
					.select(["id", "stripeProductId"])
					.where("slug", "=", slug)
					.executeTakeFirst();

				if (!title) throw new TRPCError({ code: "NOT_FOUND" });

				if (title.stripeProductId) {
					const stripe = getStripeClient();
					if (!stripe)
						throw new TRPCError({
							code: "INTERNAL_SERVER_ERROR",
							message: "Failed to initialize Stripe client",
						});

					try {
						const newPrice = await stripe.prices.create({
							product: title.stripeProductId,
							unit_amount: price,
							currency: currency.toLowerCase(),
							active: true,
						});

						await stripe.products.update(title.stripeProductId, {
							default_price: newPrice.id,
						});
					} catch (error) {
						throw new TRPCError({
							code: "INTERNAL_SERVER_ERROR",
							message: `Failed to update Stripe price: ${error instanceof Error ? error.message : "Unknown error"}`,
						});
					}
				}

				await db
					.updateTable("titles")
					.set({ price, currency })
					.where("id", "=", title.id)
					.execute();

				return { success: true };
			},
		),
	getCheckoutUrl: authedProcedure
		.input(z.object({ titleId: z.number() }))
		.mutation(async ({ ctx: { session }, input: { titleId } }) => {
			const url = await getTitleCheckoutUrl(session.userId, titleId);
			if (!url)
				throw new TRPCError({
					code: "INTERNAL_SERVER_ERROR",
					message: "Failed to create checkout session",
				});
			return { url };
		}),
});
