import { useMutation } from "@tanstack/react-query";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { createServerFn, useServerFn } from "@tanstack/react-start";
import * as z from "zod/v4";
import Layout from "../../components/Layout";
import { useToast } from "../../components/ToastContext";
import db from "../../lib/db/db";
import generateTitle from "../../lib/openai/generateTitle";

const createTitle = createServerFn({ method: "POST" })
	.inputValidator(z.object({ titleName: z.string() }))
	.handler(async ({ data: { titleName } }) => generateTitle(titleName));

const saveTitle = createServerFn({ method: "POST" })
	.inputValidator(
		z.object({
			title: z.string(),
			chapters: z.array(
				z.object({
					title: z.string(),
					description: z.string(),
					assessmentQuestion: z.string(),
					learningObjectives: z.array(
						z.object({
							name: z.string(),
							description: z.string(),
						}),
					),
				}),
			),
		}),
	)
	.handler(async ({ data }) => {
		const nameExists = await db
			.selectFrom("titles")
			.where("name", "=", data.title)
			.select((eb) => [eb.fn.count("id").as("c")])
			.executeTakeFirstOrThrow();
		if ((nameExists.c as number) > 0)
			return {
				success: false as const,
				message: "Title name with this name already exists.",
			};
		const slugExists = await db
			.selectFrom("titles")
			.where("slug", "=", data.title.toLowerCase().replace(/\s/g, "-"))
			.select((eb) => [eb.fn.count("id").as("c")])
			.executeTakeFirstOrThrow();
		if ((slugExists.c as number) > 0)
			return {
				success: false as const,
				message: "Title slug with this name already exists.",
			};

		const maxTitleOrd = await db
			.selectFrom("titles")
			.select((eb) => [eb.fn.max("ord").as("maxOrd")])
			.executeTakeFirstOrThrow();
		const nextOrd = (maxTitleOrd.maxOrd as number) + 1;
		await db.transaction().execute(async (tx) => {
			const titleId = await tx
				.insertInto("titles")
				.values({
					name: data.title,
					slug: data.title.toLowerCase().replace(/\s/g, "-"),
					ord: nextOrd,
					currency: "USD",
					price: 4999,
					tags: [],
					color: "#999999",
				})
				.returning("id")
				.executeTakeFirstOrThrow();
			await Promise.all(
				data.chapters.map(async (chapter, index) => {
					const chapterId = await tx
						.insertInto("chapters")
						.values({
							titleId: titleId.id,
							name: chapter.title,
							slug: chapter.title.toLowerCase().replace(/\s/g, "-"),
							description: chapter.description,
							question: chapter.assessmentQuestion,
							num: index + 1,
						})
						.returning("id")
						.executeTakeFirstOrThrow();

					await Promise.all(
						chapter.learningObjectives.map((lo, loIndex) =>
							tx
								.insertInto("learningObjectives")
								.values({
									chapterId: chapterId.id,
									name: lo.name,
									slug: lo.name.toLowerCase().replace(/\s+/g, "-"),
									num: loIndex + 1,
									description: lo.description,
									defaultLesson: "",
								})
								.execute(),
						),
					);
				}),
			);
		});
		return { success: true as const, message: "Title saved successfully!" };
	});

export const Route = createFileRoute("/admin/title/new")({
	component: RouteComponent,
	loader: async ({ context: { session } }) => {
		if (session?.role !== "admin") throw redirect({ to: "/" });
	},
});

function RouteComponent() {
	const generateTitleMutation = useMutation({
		mutationFn: useServerFn(createTitle),
	});
	const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		const formData = new FormData(event.currentTarget);
		const titleName = formData.get("title") as string;
		generateTitleMutation.mutate({ data: { titleName } });
	};
	const title = generateTitleMutation.data;

	const toast = useToast();
	const saveTitleMutation = useMutation({
		mutationFn: useServerFn(saveTitle),
		onSuccess: (data: Awaited<ReturnType<typeof saveTitle>>) => {
			toast.show(data.message, { type: data.success ? "success" : "error" });
		},
	});

	return (
		<Layout>
			<Link to="/admin/titles" className="block text-blue-500 mb-4">
				&larr; Back to Titles
			</Link>
			<div>
				<h1 className="text-2xl mb-2">New Title</h1>
				{generateTitleMutation.isPending && (
					<div className="text-blue-500">Generating title...</div>
				)}
				{generateTitleMutation.isError && (
					<div className="text-red-500">
						Error generating title: {generateTitleMutation.error.message}
					</div>
				)}
				{generateTitleMutation.isSuccess && title && (
					<div className="bg-white rounded-xl p-5 leading-loose">
						<h2 className="text-3xl">{title.title}</h2>
						<div className="h-0.5 bg-gray-700 my-5" />
						<div>Chapters: {title.chapters.length}</div>
						<div>
							Learning Objectives:{" "}
							{title.chapters.reduce(
								(acc, chapter) => acc + chapter.learningObjectives.length,
								0,
							)}
						</div>
						<h3 className="mt-5">
							Review these chapters and press Save if everything looks good.
						</h3>
						<div className="h-0.5 bg-gray-700 my-5" />
						<ol className="list-decimal ml-5">
							{title.chapters.map((chapter, index) => (
								<li key={index} className="mb-2">
									<h4 className="font-semibold text-xl">{chapter.title}</h4>
									<p>
										<strong>Description:</strong> {chapter.description}
									</p>
									<p>
										<strong>Assessment Question:</strong>{" "}
										{chapter.assessmentQuestion}
									</p>
									<h5 className="font-semibold">Learning Objectives:</h5>
									<table className="ml-3 border-collapse border border-gray-300">
										<tbody>
											{chapter.learningObjectives.map((lo, loIndex) => (
												<tr key={loIndex}>
													<th className="p-2 border-t border-r border-gray-300">
														{lo.name}
													</th>
													<td className="p-2 border-t border-gray-300">
														{lo.description}
													</td>
												</tr>
											))}
										</tbody>
									</table>
									<div className="h-0.5 bg-gray-700 my-5 -ml-5" />
								</li>
							))}
						</ol>
						<div className="flex gap-5 items-center">
							<button
								type="button"
								onClick={() => generateTitleMutation.reset()}
								className="border rounded-xl px-4 py-1"
							>
								Generate Again
							</button>
							<button
								type="submit"
								onClick={() => saveTitleMutation.mutate({ data: title })}
								className="border rounded-xl px-4 py-1 bg-green-500 text-white"
								disabled={saveTitleMutation.isPending}
							>
								{saveTitleMutation.isPending ? "Saving..." : "Save"}
							</button>
						</div>
					</div>
				)}

				<form
					onSubmit={handleSubmit}
					className="flex flex-col gap-2 items-start"
				>
					<div>New title name:</div>
					<input
						type="text"
						name="title"
						placeholder="Enter title"
						defaultValue="AWS Certified AI Practitioner"
						required
						className="bg-white border rounded block p-1 w-sm"
					/>
					<button type="submit" className="border rounded p-1">
						Submit
					</button>
				</form>
			</div>
		</Layout>
	);
}
