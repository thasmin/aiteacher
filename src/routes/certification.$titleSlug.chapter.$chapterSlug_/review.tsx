import { createFileRoute, redirect } from "@tanstack/react-router";
import * as z from "zod/v4";
import LessonQuizPage from "../../components/LessonQuizPage";

export const Route = createFileRoute(
	"/certification/$titleSlug/chapter/$chapterSlug_/review",
)({
	component: RouteComponent,
	params: z.object({
		titleSlug: z.string(),
		chapterSlug: z.string(),
	}),
	loader: async ({
		context: { queryClient, trpc, session },
		params: { titleSlug, chapterSlug },
		location,
	}) => {
		if (!session)
			throw redirect({ to: "/login", search: { back: location.pathname } });
		await queryClient.ensureQueryData(
			trpc.chapters.getReviewQuestions.queryOptions(
				{ titleSlug, chapterSlug },
				{ staleTime: 0 },
			),
		);
	},
});

function RouteComponent() {
	const { titleSlug, chapterSlug } = Route.useParams();
	return (
		<LessonQuizPage
			mode="review"
			titleSlug={titleSlug}
			chapterSlug={chapterSlug}
		/>
	);
}
