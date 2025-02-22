import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { z } from "zod";
import Layout from "../components/Layout";
import { loadTitle } from "../lib/serverFns";
import { marked } from "marked";
import { createServerFn } from "@tanstack/start";
import { getDBLesson } from "../lib/db/lesson";
import getLesson from "../lib/openai/getLesson";
import { lessonQueryOptions, titleQueryOptions } from "../lib/queries";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Suspense } from "react";

const qsSchema = z.object({ answerId: z.number(), step: z.number() });

export const Route = createFileRoute("/lesson")({
	component: RouteComponent,
	validateSearch: (qs) => qsSchema.parse(qs),
	loaderDeps: (opts) => opts.search,
	loader: async ({
		context: { queryClient, session },
		deps: { answerId, step },
	}) => {
		if (!session) throw redirect({ href: "/login" });
		queryClient.ensureQueryData(titleQueryOptions(session.chapterId));
		queryClient.ensureQueryData(lessonQueryOptions(answerId, step));
	},
});

function RouteComponent() {
	const { session } = Route.parentRoute.useLoaderData();
	const titleQuery = useSuspenseQuery(titleQueryOptions(session?.chapterId));
	const { answerId, step } = Route.useSearch();
	const lessonQuery = useSuspenseQuery(lessonQueryOptions(answerId, step));
	const lesson = lessonQuery.data;
	if (!session || !lesson) return null;
	return (
		<Layout>
			<Suspense fallback={<div>Loading...</div>}>
				<h1>
					{titleQuery.data?.titleName} by {titleQuery.data?.author}
				</h1>
				<h2>
					Chapter {titleQuery.data?.chapterNum}: {titleQuery.data?.chapterName}
				</h2>
			</Suspense>
			<Suspense fallback={<div>Loading...</div>}>
				<div>Learning Objective: {lesson.loName}</div>
				<div>Question: {lesson.questionText}</div>
				<div>Your Answer: {lesson.answerText}</div>
				<div>Next Step: {lesson.stepText}</div>
				<div
					className="prose"
					dangerouslySetInnerHTML={{
						__html: `Lesson: ${marked(lesson.lessonText ?? "")}`,
					}}
				/>
				<div className="mt-3">
					<Link
						to="/new-question"
						search={{ loId: lesson.loId }}
						className="border rounded p-1"
					>
						I'm ready for another quiz
					</Link>
				</div>
			</Suspense>
		</Layout>
	);
}
