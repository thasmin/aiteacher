import { useMutation } from "@tanstack/react-query";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { createServerFn, useServerFn } from "@tanstack/react-start";
import { sql } from "kysely";
import * as z from "zod/v4";
import Layout from "../../components/Layout";
import { useToast } from "../../components/ToastContext";
import db from "../../lib/db/db";
import operations from "../../lib/openai/operations";

const generateZones = createServerFn({ method: "POST" })
	.inputValidator(z.object({ titleName: z.string() }))
	.handler(async ({ data: { titleName } }) => {
		const result = await operations.parse.zones({ titleName });
		return { titleName, zones: result.zones };
	});

const saveAluTitle = createServerFn({ method: "POST" })
	.inputValidator(
		z.object({
			titleName: z.string(),
			zones: z.array(
				z.object({
					name: z.string(),
					description: z.string(),
					alus: z.array(
						z.object({
							name: z.string(),
							coreConcepts: z.array(z.string()),
						}),
					),
				}),
			),
		}),
	)
	.handler(async ({ data }) => {
		const slug = data.titleName.toLowerCase().replace(/\s+/g, "-");

		// Check if name exists
		const nameExists = await db
			.selectFrom("titles")
			.where("name", "=", data.titleName)
			.select((eb) => [eb.fn.count("id").as("c")])
			.executeTakeFirstOrThrow();
		if ((nameExists.c as number) > 0) {
			return {
				success: false as const,
				message: "A title with this name already exists.",
			};
		}

		// Check if slug exists
		const slugExists = await db
			.selectFrom("titles")
			.where("slug", "=", slug)
			.select((eb) => [eb.fn.count("id").as("c")])
			.executeTakeFirstOrThrow();
		if ((slugExists.c as number) > 0) {
			return {
				success: false as const,
				message: "A title with this slug already exists.",
			};
		}

		// Get next ord
		const maxTitleOrd = await db
			.selectFrom("titles")
			.select((eb) => [eb.fn.max("ord").as("maxOrd")])
			.executeTakeFirstOrThrow();
		const nextOrd = ((maxTitleOrd.maxOrd as number) ?? 0) + 1;

		// Create title, zones, and ALU shells in transaction
		await db.transaction().execute(async (tx) => {
			const title = await tx
				.insertInto("titles")
				.values({
					name: data.titleName,
					slug,
					ord: nextOrd,
					currency: "USD",
					price: 4999,
					tags: [],
					color: "#3B82F6",
					contentModel: "alu",
				})
				.returning("id")
				.executeTakeFirstOrThrow();

			// Create zones and ALU shells
			for (let i = 0; i < data.zones.length; i++) {
				const zone = data.zones[i];
				const insertedZone = await tx
					.insertInto("zones")
					.values({
						titleId: title.id,
						num: i + 1,
						name: zone.name,
						slug: zone.name.toLowerCase().replace(/\s+/g, "-"),
						description: zone.description,
						suggestedAluCount: zone.alus.length,
					})
					.returning("id")
					.executeTakeFirstOrThrow();

				// Create ALU shells for this zone
				for (let j = 0; j < zone.alus.length; j++) {
					const aluShell = zone.alus[j];
					await tx
						.insertInto("alus")
						.values({
							zoneId: insertedZone.id,
							num: j + 1,
							name: aluShell.name,
							slug: aluShell.name.toLowerCase().replace(/\s+/g, "-"),
							scenario: null,
							coreConcepts: sql`${JSON.stringify(aluShell.coreConcepts)}::jsonb`,
							keyLearningPoints: sql`'[]'::jsonb`,
						})
						.execute();
				}
			}
		});

		return {
			success: true as const,
			message: "Title and zones created!",
			slug,
		};
	});

export const Route = createFileRoute("/admin/title/new-alu")({
	component: RouteComponent,
	loader: async ({ context: { session } }) => {
		if (session?.role !== "admin") throw redirect({ to: "/" });
	},
});

function RouteComponent() {
	const toast = useToast();

	const generateMutation = useMutation({
		mutationFn: useServerFn(generateZones),
		onError: (error) => {
			console.error("Failed to generate zones:", error);
			toast.show(`Failed to generate zones: ${error.message}`, {
				type: "error",
			});
		},
	});

	const saveMutation = useMutation({
		mutationFn: useServerFn(saveAluTitle),
		onSuccess: (data: Awaited<ReturnType<typeof saveAluTitle>>) => {
			toast.show(data.message, { type: data.success ? "success" : "error" });
		},
		onError: (error) => {
			console.error("Failed to save title:", error);
			toast.show(`Failed to save title: ${error.message}`, { type: "error" });
		},
	});

	const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		const formData = new FormData(event.currentTarget);
		const titleName = formData.get("titleName") as string;
		generateMutation.mutate({ data: { titleName } });
	};

	const generated = generateMutation.data;

	return (
		<Layout title="New ALU Title" backTo="/admin/titles">
			<div className="max-w-4xl mx-auto">
				{/* Input Form */}
				{!generated && (
					<form onSubmit={handleSubmit} className="space-y-4">
						<div>
							<label
								htmlFor="titleName"
								className="block text-sm font-medium text-gray-700 mb-1"
							>
								Title Name
							</label>
							<input
								type="text"
								id="titleName"
								name="titleName"
								placeholder="e.g., AWS Certified AI Practitioner"
								required
								className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-sky-500 focus:border-transparent"
							/>
						</div>
						<button
							type="submit"
							disabled={generateMutation.isPending}
							className="px-6 py-2 bg-sky-dark text-white rounded-lg hover:bg-sky-dark/90 disabled:opacity-50 transition-all"
						>
							{generateMutation.isPending
								? "Generating Zones..."
								: "Generate Zones"}
						</button>
					</form>
				)}

				{/* Error State */}
				{generateMutation.isError && (
					<div className="mt-4 p-4 bg-red-50 text-red-700 rounded-lg">
						Error: {generateMutation.error.message}
					</div>
				)}

				{/* Generated Zones Review */}
				{generated && (
					<div className="space-y-6">
						<div className="bg-white rounded-xl p-6 shadow border border-gray-200">
							<h2 className="text-2xl font-bold mb-2">{generated.titleName}</h2>
							<p className="text-gray-600 mb-4">
								{generated.zones.length} zones generated
							</p>

							<div className="space-y-4">
								{generated.zones.map((zone, index) => (
									<div
										key={index}
										className="border border-gray-200 rounded-lg p-4"
									>
										<div className="flex items-start justify-between">
											<div>
												<h3 className="font-semibold">
													Zone {index + 1}: {zone.name}
												</h3>
												<p className="text-sm text-gray-600 mt-1">
													{zone.description}
												</p>
											</div>
											<span className="text-xs bg-gray-100 px-2 py-1 rounded">
												{zone.alus.length} ALU
												{zone.alus.length !== 1 ? "s" : ""}
											</span>
										</div>
									</div>
								))}
							</div>
						</div>

						<div className="flex gap-4">
							<button
								type="button"
								onClick={() => generateMutation.reset()}
								className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 transition-all"
							>
								Generate Again
							</button>
							<button
								type="button"
								onClick={() =>
									saveMutation.mutate({
										data: {
											titleName: generated.titleName,
											zones: generated.zones,
										},
									})
								}
								disabled={saveMutation.isPending}
								className="px-6 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50 transition-all"
							>
								{saveMutation.isPending ? "Saving..." : "Save Title & Zones"}
							</button>
						</div>

						{saveMutation.isSuccess &&
							(saveMutation.data as Awaited<ReturnType<typeof saveAluTitle>>)
								.success && (
								<div className="p-4 bg-green-50 text-green-700 rounded-lg">
									Title created!{" "}
									<Link
										to="/admin/zones"
										className="underline hover:no-underline"
									>
										Go to Zones
									</Link>{" "}
									to start generating ALUs.
								</div>
							)}
					</div>
				)}
			</div>
		</Layout>
	);
}
