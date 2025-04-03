import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Suspense, useState } from "react";
import { z } from "zod";
import AskQuestion from "../components/AskQuestion";
import Layout from "../components/Layout";
import { loQueryOptions, titleQueryOptions } from "../lib/queries";
import { loadLOQuestions } from "../lib/serverFns";
import answerQuestions from "../lib/serverFns/answerQuestions";

const loQuestionsQueryOptions = (loId: number) => ({
	queryKey: ["lo", loId, "questions"],
	queryFn: () => loadLOQuestions({ data: { loId } }),
});

const qsSchema = z.object({ loId: z.number() });
export const Route = createFileRoute("/ask-question")({
	component: RouteComponent,
	validateSearch: (qs) => qsSchema.parse(qs),
	loaderDeps: (opts) => opts.search,
	loader: async ({ context: { queryClient, session }, deps: { loId } }) => {
		if (!session) throw redirect({ href: "/login" });
		await Promise.all([
			queryClient.ensureQueryData(titleQueryOptions(session.chapterId)),
			queryClient.ensureQueryData(loQueryOptions(loId)),
		]);
	},
});

function RouteComponent() {
	const { session } = Route.parentRoute.useLoaderData();
	const titleQuery = useSuspenseQuery(titleQueryOptions(session?.chapterId));
	const { loId } = Route.useSearch();
	const loQuery = useSuspenseQuery(loQuestionsQueryOptions(loId));

	const [answers, setAnswers] = useState<string[]>([]);

	const router = useRouter();
	const answerMutation = useMutation({
		mutationFn: useServerFn(answerQuestions),
		onSuccess: () => router.navigate({ to: "/feedback", search: { loId } }),
	});
	const handleCheckAnswers = async () => {
		answerMutation.mutate({
			data: answers.map((answer, index) => ({
				questionId: loQuery.data.questions[index].id,
				answer,
			})),
		});
	};

	return (
		<Layout>
			<Suspense fallback={<div>Loading...</div>}>
				<h1>
					{titleQuery.data?.titleName} by {titleQuery.data?.author}
				</h1>
				<h2>
					Learning Objectives for Chapter {titleQuery.data?.chapterNum}:{" "}
					{titleQuery.data?.chapterName}
				</h2>
			</Suspense>

			{loQuery.data.lo && (
				<p>Here's your question to learn about {loQuery.data.lo.name}:</p>
			)}
			<Suspense fallback={<div>Loading...</div>}>
				{loQuery.data.questions.map((q, index) => (
					<AskQuestion
						key={q.id}
						question={q}
						answer={answers[index]}
						onAnswer={(a) => {
							const update = [...answers];
							update[index] = a;
							setAnswers(update);
						}}
					/>
				))}
			</Suspense>

			<button
				type="button"
				className="rounded border bg-blue-500 text-white py-1 px-3 mt-2 hover:bg-blue-600"
				onClick={handleCheckAnswers}
			>
				Check Answers
			</button>
		</Layout>
	);
}
