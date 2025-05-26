import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { createServerFn, useServerFn } from "@tanstack/react-start";
import { AnimatePresence, motion } from "framer-motion";
import { marked } from "marked";
import { useEffect, useState } from "react";
import z from "zod";
import AskQuestion from "../components/AskQuestion";
import Layout from "../components/Layout";
import { getSession } from "../lib/auth";
import { loadSession } from "../lib/authClient";
import db from "../lib/db/db";
import getQuestions from "../lib/openai/getQuestion";
import { progressQueryOptions } from "../lib/queries";
import answerQuestions from "../lib/serverFns/answerQuestions";
import { getLearningObjective } from "../lib/shared/learningObjectives";

const loadLO = createServerFn({ method: "GET" })
	.validator(
		z.object({
			titleSlug: z.string(),
			chapterSlug: z.string(),
			loSlug: z.string(),
		}),
	)
	.handler(async ({ data: { titleSlug, chapterSlug, loSlug } }) =>
		getLearningObjective(titleSlug, chapterSlug, loSlug),
	);

const loQueryOptions = (
	titleSlug: string,
	chapterSlug: string,
	loSlug: string,
) => ({
	queryKey: ["title", titleSlug, "chapter", chapterSlug, "lo", loSlug],
	queryFn: () => loadLO({ data: { titleSlug, chapterSlug, loSlug } }),
});

const getLO = async (
	titleSlug: string,
	chapterSlug: string,
	loSlug: string,
) => {
	return db
		.selectFrom("learningObjectives as lo")
		.leftJoin("latestEvaluations as l", "lo.id", "l.loId")
		.innerJoin("chapters as c", "lo.chapterId", "c.id")
		.innerJoin("titles as t", "c.titleId", "t.id")
		.select([
			"lo.id",
			"lo.name",
			"lo.description",
			"l.lesson",
			"c.name as chapterName",
			"c.num as chapterNum",
			"t.name as titleName",
		])
		.where("lo.slug", "=", loSlug)
		.where("c.slug", "=", chapterSlug)
		.where("t.slug", "=", titleSlug)
		.executeTakeFirstOrThrow();
};

export const loadLOQuestions = createServerFn({ method: "GET" })
	.validator(
		z.object({
			titleSlug: z.string(),
			chapterSlug: z.string(),
			loSlug: z.string(),
		}),
	)
	.handler(async ({ data: { titleSlug, chapterSlug, loSlug } }) => {
		const session = await getSession();
		if (!session) throw new Error("No session found");

		const lo = await getLO(titleSlug, chapterSlug, loSlug);

		const evalSubquery = db
			.selectFrom("evaluations")
			.select(db.fn.max<number>("id").as("id"))
			.where("loId", "=", lo.id)
			.where("userId", "=", session.userId);

		const data = await db
			.selectFrom("questions as q")
			.innerJoin("evaluations as e", (join) =>
				join.onRef("q.evalId", "=", "e.id").on("e.id", "in", evalSubquery),
			)
			.select([
				"q.id as questionId",
				"q.text as questionText",
				"q.type",
				"q.options",
				"q.correctOption",
			])
			.orderBy("q.type", "asc")
			.orderBy("q.id")
			.execute();

		if (data.length > 0 && data[0].questionId) {
			return {
				lo,
				questions: data.map((d) => ({
					id: d.questionId ?? -1,
					text: d.questionText,
					type: d.type,
					options: d.options,
					correctOption: d.correctOption,
				})),
			};
		}

		return { lo, questions: await getQuestions(lo.id) };
	});

const loQuestionsQueryOptions = (
	titleSlug: string,
	chapterSlug: string,
	loSlug: string,
) => ({
	queryKey: [
		"title",
		titleSlug,
		"chapter",
		chapterSlug,
		"lo",
		loSlug,
		"questions",
	],
	queryFn: () => loadLOQuestions({ data: { titleSlug, chapterSlug, loSlug } }),
});

export const Route = createFileRoute(
	"/title/$titleSlug/chapter/$chapterSlug_/lesson/$loSlug",
)({
	component: RouteComponent,
	params: z.object({
		titleSlug: z.string(),
		chapterSlug: z.string(),
		loSlug: z.string(),
	}),
	loader: async ({
		context: { queryClient },
		params: { titleSlug, chapterSlug, loSlug },
	}) => {
		if (!loadSession()) throw redirect({ href: "/login" });
		await queryClient.ensureQueryData(
			loQueryOptions(titleSlug, chapterSlug, loSlug),
		);
	},
});

// hash function from https://stackoverflow.com/a/52171480
const cyrb53 = (str: string, seed = 0) => {
	let h1 = 0xdeadbeef ^ seed;
	let h2 = 0x41c6ce57 ^ seed;
	for (let i = 0, ch: number; i < str.length; i++) {
		ch = str.charCodeAt(i);
		h1 = Math.imul(h1 ^ ch, 2654435761);
		h2 = Math.imul(h2 ^ ch, 1597334677);
	}
	h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
	h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
	h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
	h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
	return 4294967296 * (2097151 & h2) + (h1 >>> 0);
};

const answersSchema = z.array(z.string());

function RouteComponent() {
	const { titleSlug, chapterSlug, loSlug } = Route.useParams();
	const loQuery = useQuery(
		loQuestionsQueryOptions(titleSlug, chapterSlug, loSlug),
	);
	const lo = loQuery.data?.lo;
	const questions = loQuery.data?.questions;

	const storageKey = `answers-${cyrb53(`${titleSlug}-${chapterSlug}-${loSlug}`)}`;
	const [answers, setAnswers] = useState<string[]>([]);
	useEffect(() => {
		try {
			const answersStr = window.sessionStorage.getItem(storageKey);
			if (!answersStr) return;
			const answers = answersSchema.safeParse(JSON.parse(answersStr));
			if (!answers.success) return;
			setAnswers(answers.data);
		} catch (error) {
			console.error("Error parsing answers from session storage:", error);
		}
	}, [storageKey]);

	const router = useRouter();
	const queryClient = useQueryClient();
	const answerMutation = useMutation({
		mutationFn: useServerFn(answerQuestions),
		onSuccess: () => {
			queryClient.invalidateQueries(progressQueryOptions(titleSlug));
			router.navigate({
				to: "/title/$titleSlug/chapter/$chapterSlug/feedback/$loSlug",
				params: { titleSlug, chapterSlug, loSlug },
			});
		},
	});
	const handleCheckAnswers = async () => {
		if (!questions) return;
		window.sessionStorage.removeItem(storageKey);
		answerMutation.mutate({
			data: answers.map((answer, index) => ({
				questionId: questions[index].id,
				answer,
			})),
		});
	};

	const [currentCardIndex, setCurrentCardIndex] = useState(0);
	const totalCards = questions ? questions.length + 1 : 1; // +1 for the lesson card

	const handlePrevCard = () => {
		setCurrentCardIndex((prev) => Math.max(0, prev - 1));
		document.querySelector("#content")?.scrollIntoView({
			behavior: "smooth",
			block: "start",
		});
	};

	const handleNextCard = () => {
		setCurrentCardIndex((prev) => Math.min(totalCards - 1, prev + 1));
		document.querySelector("#content")?.scrollIntoView({
			behavior: "smooth",
			block: "start",
		});
	};

	if (!lo || !questions)
		return (
			<Layout>
				<div className="animate-spin">loading...</div>
			</Layout>
		);

	const handleAnswer = (index: number, answer: string) => {
		const update = [...answers];
		update[index] = answer;
		setAnswers(update);
		window.sessionStorage.setItem(storageKey, JSON.stringify(update));
	};

	return (
		<Layout title={lo.name}>
			<div id="content" className="h-full flex flex-col gap-4">
				<ul className="flex">
					<AnimatePresence mode="popLayout">
						{currentCardIndex === 0 && (
							<motion.li
								initial={{ opacity: 0, x: 200 }}
								animate={{ opacity: 1, x: 0 }}
								exit={{ x: -200, opacity: 0 }}
								transition={{ duration: 0.3 }}
								className="rounded-4xl overflow-hidden flex-1 bg-white w-full"
							>
								<div className="min-w-full h-full overflow-scroll">
									<h2 className="text-xl font-bold px-10 md:px-20 py-4 border-b border-[#F1F0EC]">
										Assess your knowledge
									</h2>
									<div
										className="prose max-w-full px-10 md:px-20 py-4 prose-hr:my-8"
										dangerouslySetInnerHTML={{
											__html: marked(lo.lesson ?? "") as string,
										}}
									/>
								</div>
							</motion.li>
						)}
						{currentCardIndex > 0 && (
							<motion.li
								key={currentCardIndex}
								initial={{ opacity: 0, x: 200 }}
								animate={{ opacity: 1, x: 0 }}
								exit={{ x: -200, opacity: 0 }}
								transition={{ duration: 0.3 }}
								className="rounded-4xl overflow-hidden flex-1 bg-white w-full"
							>
								<AskQuestion
									index={currentCardIndex - 1}
									question={questions[currentCardIndex - 1]}
									answer={answers[currentCardIndex - 1] ?? ""}
									onAnswer={(a) => handleAnswer(currentCardIndex - 1, a)}
								/>
							</motion.li>
						)}
					</AnimatePresence>
				</ul>
				<div className="flex justify-center">
					<div className="flex items-center gap-1 px-2 py-1 bg-black rounded-full text-white tracking-tighter">
						<button
							type="button"
							onClick={handlePrevCard}
							disabled={currentCardIndex <= 0}
							className="disabled:opacity-50"
						>
							<svg
								className="w-6 h-6 fill-none -scale-x-100"
								viewBox="0 0 25 26"
							>
								<title>left arrow</title>
								<path
									d="M14.1128 6.30966L20.5311 13.5381M20.5311 13.5381L13.6242 20.3011M20.5311 13.5381L4.54086 12.9797"
									stroke="white"
									strokeWidth="2"
									strokeLinecap="round"
									strokeLinejoin="round"
								/>
							</svg>
						</button>
						<button
							type="button"
							onClick={handleCheckAnswers}
							disabled={
								answers.filter((a) => a !== "").length !== questions.length
							}
							className={
								currentCardIndex >= totalCards - 1
									? "px-1 disabled:opacity-50"
									: "px-1 "
							}
						>
							{currentCardIndex < totalCards - 1
								? `${currentCardIndex + 1} of ${totalCards}`
								: "Check answers"}
						</button>
						<button
							type="button"
							onClick={handleNextCard}
							disabled={currentCardIndex >= totalCards - 1}
							className="disabled:opacity-50"
						>
							<svg className="w-6 h-6 fill-none" viewBox="0 0 25 26">
								<title>right arrow</title>
								<path
									d="M14.1128 6.30966L20.5311 13.5381M20.5311 13.5381L13.6242 20.3011M20.5311 13.5381L4.54086 12.9797"
									stroke="white"
									strokeWidth="2"
									strokeLinecap="round"
									strokeLinejoin="round"
								/>
							</svg>
						</button>
					</div>
				</div>
			</div>
		</Layout>
	);
}
