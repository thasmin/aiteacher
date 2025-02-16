import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { c } from "vinxi/dist/types/lib/logger";
import { z } from "zod";
import Layout from "../components/Layout";
import { loadTitle, loadUser } from "../lib/serverFns";
import { marked } from "marked";
import { createServerFn } from "@tanstack/start";
import { getDBLesson } from "../lib/db/lesson";
import getLesson from "../lib/openai/getLesson";

const qsSchema = z.object({ answerId: z.number(), step: z.number() });

const loadLesson = createServerFn({ method: "GET" })
	.validator((data: unknown) => qsSchema.parse(data))
	.handler(async ({ data: { answerId, step } }) => {
		const data = getDBLesson(+answerId, step);
		if (!data) {
			console.error("Answer not found");
			return null;
		}
		const stepText = JSON.parse(data.nextSteps)[step];
		if (!stepText) {
			console.error("Step not found");
			return null;
		}

		let lessonText = data.lessonText;
		if (!lessonText) {
			lessonText = await getLesson(data.answerId, step).then(
				(data) => data?.text ?? "",
			);
		}

		return {
			loId: data.loId,
			loName: data.loName,
			questionText: data.questionText,
			answerText: data.answerText,
			stepText,
			lessonText,
		};
	});

export const Route = createFileRoute("/lesson")({
	component: RouteComponent,
	validateSearch: (qs) => qsSchema.parse(qs),
	loaderDeps: (opts) => opts.search,
	loader: async ({ deps: { answerId, step } }) => {
		const chapterId = 1;
		const user = await loadUser();
		if (!user) throw redirect({ href: "/login" });
		const [title, lesson] = await Promise.all([
			loadTitle({ data: chapterId }),
			loadLesson({ data: { answerId, step } }),
		]);
		if (!title || !lesson) {
			console.error("Title or lesson not found");
			throw redirect({ href: "/" });
		}
		return { user, title, lesson };
	},
});

function RouteComponent() {
	const state = Route.useLoaderData();
	return (
		<Layout user={state.user}>
			<h1>
				{state.title.titleName} by {state.title.author}
			</h1>
			<h2>
				Chapter {state.title.chapterNum}: {state.title.chapterName}
			</h2>
			<div>Learning Objective: {state.lesson.loName}</div>
			<div>Question: {state.lesson.questionText}</div>
			<div>Your Answer: {state.lesson.answerText}</div>
			<div>Next Step: {state.lesson.stepText}</div>
			<div
				className="prose"
				dangerouslySetInnerHTML={{
					__html: `Lesson: ${marked(state.lesson.lessonText ?? "")}`,
				}}
			/>
			<div className="mt-3">
				<Link
					to="/ask-question"
					search={{ loId: state.lesson.loId }}
					className="border rounded p-1"
				>
					I'm ready for another quiz
				</Link>
			</div>
		</Layout>
	);
}
