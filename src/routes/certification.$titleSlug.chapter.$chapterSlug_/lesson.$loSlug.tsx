import { createFileRoute, redirect } from "@tanstack/react-router";
import * as z from "zod/v4";
import LessonQuizPage from "../../components/LessonQuizPage";

export const Route = createFileRoute(
	"/certification/$titleSlug/chapter/$chapterSlug_/lesson/$loSlug",
)({
	component: RouteComponent,
	params: z.object({
		titleSlug: z.string(),
		chapterSlug: z.string(),
		loSlug: z.string(),
	}),
	loader: async ({
		context: { queryClient, trpc, session },
		params: { titleSlug, chapterSlug, loSlug },
		location,
	}) => {
		if (!session)
			throw redirect({ to: "/login", search: { back: location.pathname } });
		await queryClient.ensureQueryData(
			trpc.los.questions.queryOptions(
				{ titleSlug, chapterSlug, loSlug },
				{ staleTime: 0 },
			),
		);
	},
});

function RouteComponent() {
	const { titleSlug, chapterSlug, loSlug } = Route.useParams();
	return (
		<LessonQuizPage
			mode="lesson"
			titleSlug={titleSlug}
			chapterSlug={chapterSlug}
			loSlug={loSlug}
		/>
	);
}
