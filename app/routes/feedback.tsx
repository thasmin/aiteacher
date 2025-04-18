import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { marked } from "marked";
import { z } from "zod";
import Layout from "../components/Layout";
import { titleQueryOptions } from "../lib/queries";
import loadLOAnswers from "../lib/serverFns/loadLOAnswers";

const qsSchema = z.object({ loId: z.number() });
export const Route = createFileRoute("/feedback")({
	component: RouteComponent,
	validateSearch: (qs) => qsSchema.parse(qs),
	loaderDeps: (opts) => opts.search,
	loader: async ({ context: { queryClient, session }, deps: { loId } }) => {
		if (!session) throw redirect({ href: "/login" });
		await Promise.all([
			queryClient.ensureQueryData(titleQueryOptions(session.chapterId)),
			queryClient.ensureQueryData(loAnswersQueryOptions(loId)),
		]);
	},
});

export const loAnswersQueryOptions = (loId: number) => ({
	queryKey: ["lo", loId, "questions"],
	queryFn: () => loadLOAnswers({ data: { loId } }),
});

function RouteComponent() {
	const { session } = Route.parentRoute.useLoaderData();
	const titleQuery = useSuspenseQuery(titleQueryOptions(session?.chapterId));
	const { loId } = Route.useSearch();
	const loQuery = useSuspenseQuery(loAnswersQueryOptions(loId));
	return (
		<Layout>
			<h1>
				{titleQuery.data?.titleName} by {titleQuery.data?.author}
			</h1>
			<h2>
				Chapter {titleQuery.data?.chapterNum}: {titleQuery.data?.chapterName}
			</h2>
			<div>Learning Objective: {loQuery.data?.lo?.name}</div>

			<div className="flex flex-col gap-2 mt-3">
				{loQuery.data.questions.map((q) => (
					<div
						key={q.id}
						className="flex flex-col gap-4 items-start border rounded p-2"
					>
						<div className="prose">{q.text}</div>
						<div className="prose">
							<strong>Your answer:</strong> {q.answerText}
						</div>
						{q.type === "multiple_choice" && q.score === 100 && (
							<div className="flex gap-2 items-center text-green-700">
								<svg className="w-4 h-4" viewBox="0 0 32 32">
									<title>checkmark</title>
									<polygon
										className="fill-current"
										points="11.941,28.877 0,16.935 5.695,11.24 11.941,17.486 26.305,3.123 32,8.818"
									/>
								</svg>
								Correct!
							</div>
						)}
						{q.type === "multiple_choice" && q.score === 0 && (
							<div className="flex gap-2 items-center text-red-700">
								<svg className="w-4 h-4" viewBox="0 0 200 200">
									<title>x</title>
									<path
										className="fill-current"
										d="M114,100l49-49a9.9,9.9,0,0,0-14-14L100,86,51,37A9.9,9.9,0,0,0,37,51l49,49L37,149a9.9,9.9,0,0,0,14,14l49-49,49,49a9.9,9.9,0,0,0,14-14Z"
									/>
								</svg>
								Incorrect.
							</div>
						)}
						{q.type === "short_answer" && (
							<div className="prose">
								Your score is {q.score}. {q.feedback}
							</div>
						)}
					</div>
				))}
			</div>

			<h2 className="mt-2 text-2xl">Lesson</h2>
			{/*
			<div>
				<Link
					to="/flashcards"
					search={{ answerId: answer.answerId }}
					className="border rounded p-1"
				>
					View Flashcards
				</Link>
			</div>
			*/}

			{loQuery.data.lo.lesson && (
				<div
					className="prose"
					dangerouslySetInnerHTML={{
						__html: `${marked(loQuery.data.lo.lesson ?? "")}`,
					}}
				/>
			)}
		</Layout>
	);
}
