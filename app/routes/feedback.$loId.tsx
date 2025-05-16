import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute, redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import Layout from "../components/Layout";
import { numericIdSchema } from "../lib/apiHelpers";
import { getSession } from "../lib/auth";
import db from "../lib/db/db";
import { ArrowIcon } from "../lib/icons";
import { chapterQueryOptions } from "../lib/queries";
import loadLOAnswers from "../lib/serverFns/loadLOAnswers";

const getChapterSlug = createServerFn({ method: "GET" })
	.validator(z.object({ loId: z.number() }))
	.handler(async ({ data: { loId } }) => {
		const session = await getSession();
		if (!session) throw new Error("No session found");
		return db
			.selectFrom("learningObjectives as lo")
			.innerJoin("chapters as c", "lo.chapterId", "c.id")
			.innerJoin("titles as t", "c.titleId", "t.id")
			.select(["t.slug as titleSlug", "c.slug as chapterSlug"])
			.where("lo.id", "=", loId)
			.executeTakeFirstOrThrow()
			.then((t) => ({ titleSlug: t.titleSlug, chapterSlug: t.chapterSlug }));
	});

export const Route = createFileRoute("/feedback/$loId")({
	component: RouteComponent,
	params: z.object({ loId: numericIdSchema }),
	loader: async ({ context: { queryClient, session }, params: { loId } }) => {
		if (!session) throw redirect({ href: "/login" });
		const { titleSlug, chapterSlug } = await getChapterSlug({ data: { loId } });
		await Promise.all([
			queryClient.ensureQueryData(chapterQueryOptions(titleSlug, chapterSlug)),
			queryClient.ensureQueryData(loAnswersQueryOptions(loId)),
		]);
		return { session, titleSlug, chapterSlug };
	},
});

export const loAnswersQueryOptions = (loId: number) => ({
	queryKey: ["lo", loId, "answers"],
	queryFn: () => loadLOAnswers({ data: { loId } }),
});

function RouteComponent() {
	const { titleSlug, chapterSlug } = Route.useLoaderData();
	const titleQuery = useSuspenseQuery(
		chapterQueryOptions(titleSlug, chapterSlug),
	);
	const { loId } = Route.useParams();
	const loQuery = useSuspenseQuery(loAnswersQueryOptions(loId));
	if (!loQuery.data)
		return (
			<Layout>
				<div className="animate-spin">loading...</div>
			</Layout>
		);

	return (
		<Layout
			title={
				<div className="text-center">
					Chapter {titleQuery.data.chapterNum}
					<span className="inline-block w-2 md:w-4" />
					<span className="font-semibold">{titleQuery.data.chapterName}</span>
				</div>
			}
		>
			<div className="relative rounded-4xl flex-1 bg-white pb-10">
				<h2 className="px-10 md:px-20 text-xl font-semibold py-4 border-b border-[#F1F0EC]">
					Assess your knowledge
				</h2>
				<div className="px-10 md:px-20 py-6 flex flex-col gap-6 border-b border-[#F1F0EC]">
					<div className="text-3xl">{loQuery.data.lo.name}</div>
					<div>{loQuery.data.lo.description}</div>
				</div>
				{loQuery.data.questions.map((q, index) => (
					<div
						key={q.id}
						className="px-10 md:px-20 py-4 [&:not(:last-child)]:border-b border-[#F1F0EC]"
					>
						<div className="text-3xl font-semibold">Question {index + 1}</div>
						<div className="text-xl mt-2">{q.text}</div>
						<div className="text-2xl font-semibold mt-6">You answered</div>
						<div className="mt-2 mb-1 text-xl">{q.answerText}</div>
						<div>
							{q.type === "multiple_choice" && q.score === 100 && (
								<div className="flex gap-2.5 items-center">
									<svg className="w-8 h-8 fill-none" viewBox="0 0 32 32">
										<title>check</title>
										<path
											d="M5.62207 15.5636L12.7637 22.9809L26.4977 8.7168"
											stroke="#828282"
											strokeWidth="2.66"
											strokeLinecap="round"
											strokeLinejoin="round"
										/>
									</svg>

									<div className="text-xl text-[#828282]">{q.feedback}</div>
								</div>
							)}
							{q.type === "multiple_choice" && q.score === 0 && (
								<div className="flex gap-2 items-center">
									<svg className="w-8 h-8" viewBox="0 0 200 200">
										<title>x</title>
										<path
											className="fill-red-700/50"
											d="M114,100l49-49a9.9,9.9,0,0,0-14-14L100,86,51,37A9.9,9.9,0,0,0,37,51l49,49L37,149a9.9,9.9,0,0,0,14,14l49-49,49,49a9.9,9.9,0,0,0,14-14Z"
										/>
									</svg>
									<div className="text-xl text-[#828282]">{q.feedback}</div>
								</div>
							)}
							{q.type === "short_answer" && (
								<div className="prose">
									Your score is {q.score}. {q.feedback}
								</div>
							)}
						</div>
					</div>
				))}
			</div>

			<div className="flex justify-center mt-5">
				<Link
					className="flex gap-1 px-2 py-1 bg-black rounded-full text-white"
					to="/title/$slug/progress"
					params={{ slug: titleSlug }}
				>
					Next Up
					<ArrowIcon />
				</Link>
			</div>
		</Layout>
	);
}
