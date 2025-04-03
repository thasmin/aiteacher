import {
	useMutation,
	useQueryClient,
	useSuspenseQuery,
} from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { createServerFn, useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import SyntaxHighlighter from "react-syntax-highlighter";
import { z } from "zod";
import Layout from "../../components/Layout";
import {
	convertExternalUrlToMarkdown,
	getResource,
	getResourceSections,
	reformatMarkdownContent,
	updateResourceMarkdown,
} from "../../lib/fileServerFns";

const loadResource = createServerFn({ method: "GET" })
	.validator(z.object({ resourceId: z.number() }))
	.handler(async ({ data: { resourceId } }) => {
		const data = await getResource({ data: { resourceId } });
		return { resource: data };
	});

const resourceQuery = (resourceId: number) => ({
	queryKey: ["resource", resourceId],
	queryFn: () => loadResource({ data: { resourceId } }),
});

const loadResourceSections = createServerFn({ method: "GET" })
	.validator(z.object({ resourceId: z.number() }))
	.handler(async ({ data: { resourceId } }) => {
		const data = await getResourceSections({ data: { resourceId } });
		return { sections: data };
	});

const sectionsQuery = (resourceId: number) => ({
	queryKey: ["resource", resourceId, "sections"],
	queryFn: () => loadResourceSections({ data: { resourceId } }),
});

export const Route = createFileRoute("/admin/resource/$id/sections")({
	params: z.object({ id: z.string().regex(/^\d+$/).transform(Number) }),
	loader: async ({ params, context: { queryClient } }) => {
		await Promise.all([
			queryClient.ensureQueryData(resourceQuery(params.id)),
			queryClient.ensureQueryData(sectionsQuery(params.id)),
		]);
	},
	component: RouteComponent,
});

function RouteComponent() {
	const params = Route.useParams();
	const resource = useSuspenseQuery(resourceQuery(params.id)).data?.resource;
	const sections = useSuspenseQuery(sectionsQuery(params.id)).data?.sections;
	const [isEditing, setIsEditing] = useState(false);
	const [markdown, setMarkdown] = useState("");
	const [isReformatting, setIsReformatting] = useState(false);

	const queryClient = useQueryClient();
	const recalculateSections = useMutation({
		mutationFn: useServerFn(convertExternalUrlToMarkdown),
		onSuccess: () => {
			queryClient.invalidateQueries({
				queryKey: ["resource", params.id, "sections"],
			});
		},
	});

	const updateMarkdown = useMutation({
		mutationFn: useServerFn(updateResourceMarkdown),
		onSuccess: () => {
			queryClient.invalidateQueries({
				queryKey: ["resource", params.id],
			});
			queryClient.invalidateQueries({
				queryKey: ["resource", params.id, "sections"],
			});
			setIsEditing(false);
		},
	});

	const reformatMutation = useMutation({
		mutationFn: useServerFn(reformatMarkdownContent),
		onMutate: () => {
			setIsReformatting(true);
		},
		onSuccess: (data: { reformattedMarkdown: string }) => {
			setMarkdown(data.reformattedMarkdown);
			setIsReformatting(false);
		},
		onError: () => {
			setIsReformatting(false);
		},
	});

	const handleStartEditing = () => {
		setMarkdown(resource?.markdownContent || "");
		setIsEditing(true);
	};

	const handleReformatMarkdown = () => {
		if (!markdown) return;
		reformatMutation.mutate({ data: { markdown } });
	};

	const handleSaveMarkdown = () => {
		updateMarkdown.mutate({
			data: {
				resourceId: params.id,
				markdown,
			},
		});
	};

	if (!resource || !sections) return null;

	if (isEditing) {
		return (
			<Layout>
				<div className="max-w-4xl mx-auto">
					<div className="mb-4">
						<h2 className="text-lg font-semibold">Editing Markdown</h2>
						<p className="text-sm text-gray-600">
							{resource.externalUrl ||
								resource.originalName ||
								"Unknown Resource"}
						</p>
					</div>

					<div className="mb-4">
						<textarea
							value={markdown}
							onChange={(e) => setMarkdown(e.target.value)}
							className="w-full h-96 border rounded-md p-2 font-mono text-sm"
							placeholder="Enter markdown content..."
						/>
					</div>

					<div className="flex gap-2 mb-4">
						<button
							type="button"
							className="px-3 py-1 bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:bg-blue-300"
							onClick={handleSaveMarkdown}
							disabled={updateMarkdown.isPending}
						>
							{updateMarkdown.isPending ? "Saving..." : "Save"}
						</button>
						<button
							type="button"
							className="px-3 py-1 bg-gray-200 text-gray-800 rounded-md hover:bg-gray-300"
							onClick={() => setIsEditing(false)}
							disabled={updateMarkdown.isPending}
						>
							Cancel
						</button>
						<button
							type="button"
							className="px-3 py-1 bg-yellow-100 text-yellow-800 rounded-md hover:bg-yellow-200 disabled:bg-yellow-50 disabled:text-yellow-400 ml-auto"
							onClick={handleReformatMarkdown}
							disabled={!markdown || isReformatting}
						>
							{isReformatting ? "Reformatting..." : "Reformat with AI"}
						</button>
					</div>

					{updateMarkdown.isError && (
						<div className="text-red-500 mb-4">
							{updateMarkdown.error.message}
						</div>
					)}

					{reformatMutation.isError && (
						<div className="text-red-500 mb-4">
							{reformatMutation.error.message}
						</div>
					)}
				</div>
			</Layout>
		);
	}

	return (
		<Layout>
			<div className="max-w-4xl mx-auto">
				<div className="flex justify-between items-center mb-4">
					<div className="text-md text-green-600 mt-1">
						{resource.externalUrl
							? resource.externalUrl
							: resource.originalName
								? resource.originalName
								: "Unknown Resource"}
					</div>
					<div className="flex gap-2">
						<button
							type="button"
							className="border rounded p-1 flex items-center gap-2"
							onClick={handleStartEditing}
						>
							Edit Markdown
						</button>
						<button
							type="button"
							className="border rounded p-1 flex items-center gap-2"
							onClick={() =>
								recalculateSections.mutate({ data: { resourceId: params.id } })
							}
							disabled={recalculateSections.isPending}
						>
							Recreate Sections
							{recalculateSections.isPending && (
								<svg
									className="size-4 animate-spin text-green-500"
									fill="none"
									viewBox="0 0 24 24"
								>
									<title>pending...</title>
									<circle
										className="opacity-25"
										cx="12"
										cy="12"
										r="10"
										stroke="currentColor"
										strokeWidth="4"
									/>
									<path
										className="opacity-75"
										fill="currentColor"
										d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
									/>
								</svg>
							)}
						</button>
					</div>
				</div>

				<div>
					{sections?.map((s) => (
						<div key={s.sectionId} className="mb-5">
							<div>
								Section {s.num + 1}: {s.title}
							</div>
							<SyntaxHighlighter language="markdown" wrapLongLines>
								{s.content}
							</SyntaxHighlighter>
						</div>
					))}
				</div>
			</div>
		</Layout>
	);
}
