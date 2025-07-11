import { useQuery } from "@tanstack/react-query";
import { createFileRoute, redirect } from "@tanstack/react-router";
import Layout from "../../components/Layout";
import { useTRPC } from "../../trpc/react";

export const Route = createFileRoute(
	"/title/$titleSlug/chapter/$chapterSlug_/flashcards",
)({
	component: RouteComponent,
	loader: async ({
		context: { queryClient, session, trpc },
		params: { titleSlug, chapterSlug },
	}) => {
		if (!session) throw redirect({ href: "/login" });
		await queryClient.ensureQueryData(
			trpc.chapters.flashcards.queryOptions({ titleSlug, chapterSlug }),
		);
		return { session };
	},
});

function RouteComponent() {
	const trpc = useTRPC();
	const { titleSlug, chapterSlug } = Route.useParams();

	const flashcardsQuery = useQuery(
		trpc.chapters.flashcards.queryOptions({ titleSlug, chapterSlug }),
	);

	return (
		<Layout>
			<h1>{flashcardsQuery.data?.titleName}</h1>
			<h2>Flashcards for: {flashcardsQuery.data?.chapterName}</h2>
			<div className="flex flex-wrap gap-4">
				{flashcardsQuery.data?.flashcards?.map((f) => (
					<div
						key={f.front}
						className="w-72 h-72 flip text-center group perspective-distant"
					>
						<div className="border rounded h-full w-full transition-transform duration-500 ease-in-out transform-3d group-hover:rotate-y-180">
							<div className="absolute w-full h-full backface-hidden bg-amber-200 flex items-center justify-center p-2">
								{f.front}
							</div>
							<div className="absolute w-full h-full backface-hidden rotate-y-180 bg-blue-200 flex items-center justify-center p-2">
								{f.back}
							</div>
						</div>
					</div>
				))}
			</div>
			{flashcardsQuery.data?.flashcards &&
				flashcardsQuery.data.flashcards.length === 0 && (
					<div className="mt-3">
						No flashcards found for this chapter. Study the chapter content to
						generate flashcards.
					</div>
				)}
		</Layout>
	);
}
