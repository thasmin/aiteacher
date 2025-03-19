import {
	useMutation,
	useQueryClient,
	useSuspenseQuery,
} from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { createServerFn, useServerFn } from "@tanstack/react-start";
import SyntaxHighlighter from "react-syntax-highlighter";
import { z } from "zod";
import Layout from "../components/Layout";
import {
	convertExternalUrlToMarkdown,
	getResource,
	getResourceSections,
} from "../lib/fileServerFns";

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

export const Route = createFileRoute("/resource/$id/sections")({
	params: z.object({ id: z.string().regex(/^\d+$/).transform(Number) }),
	loader: async ({ params, context: { queryClient } }) => {
		queryClient.ensureQueryData(resourceQuery(params.id));
		queryClient.ensureQueryData(sectionsQuery(params.id));
	},
	component: RouteComponent,
});

function RouteComponent() {
	const params = Route.useParams();
	const resource = useSuspenseQuery(resourceQuery(params.id)).data?.resource;
	const sections = useSuspenseQuery(sectionsQuery(params.id)).data?.sections;

	const queryClient = useQueryClient();
	const recalculateSections = useMutation({
		mutationFn: useServerFn(convertExternalUrlToMarkdown),
		onSuccess: () => {
			queryClient.invalidateQueries({
				queryKey: ["resource", params.id, "sections"],
			});
		},
	});

	if (!resource || !sections) return null;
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
