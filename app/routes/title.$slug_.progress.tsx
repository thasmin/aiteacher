import { useQuery } from "@tanstack/react-query";
import {
	Link,
	Navigate,
	createFileRoute,
	redirect,
} from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import Layout from "../components/Layout";
import { getSession } from "../lib/auth";
import db from "../lib/db/db";

const loadProgress = createServerFn({ method: "GET" })
	.validator(z.object({ slug: z.string() }))
	.handler(async ({ data: { slug } }) => {
		const session = await getSession();
		if (!session) return { status: "no-session" };

		const { titleId, titleName } = await db
			.selectFrom("titles")
			.where("slug", "=", slug)
			.select(["id as titleId", "name as titleName"])
			.executeTakeFirstOrThrow();

		// last activity is either chapter assessment or evaluation
		const lastAssessment = await db
			.selectFrom("chapterAssessments as ca")
			.innerJoin("chapters as c", "c.id", "ca.chapterId")
			.where("c.titleId", "=", titleId)
			.where("userId", "=", session.userId)
			.orderBy("createdAt", "desc")
			.limit(1)
			.select([
				"ca.id as assessmentId",
				"ca.createdAt as lastActivity",
				"c.id as chapterId",
				"c.name as chapterName",
				"ca.score",
			])
			.executeTakeFirst();
		const lastEvaluation = await db
			.selectFrom("latestEvaluations as e")
			.innerJoin("learningObjectives as lo", "lo.id", "e.loId")
			.innerJoin("chapters as c", "c.id", "lo.chapterId")
			.where("c.titleId", "=", titleId)
			.where("userId", "=", session.userId)
			.orderBy("createdAt", "desc")
			.limit(1)
			.select([
				"e.id as evaluationId",
				"lo.id as loId",
				"e.createdAt as lastActivity",
				"c.id as chapterId",
				"c.name as chapterName",
				"e.score",
			])
			.executeTakeFirst();

		let lastActivity: "assessment" | "evaluation" | undefined;
		let lastScore: number | null = null;
		let lastChapterName: string | undefined;
		let chapterId: number | undefined;
		let loId: number | undefined;
		if (lastAssessment && !lastEvaluation) {
			lastActivity = "assessment";
			lastScore = lastAssessment.score;
			chapterId = lastAssessment.chapterId;
			lastChapterName = lastAssessment.chapterName;
		}
		if (!lastAssessment && lastEvaluation) {
			lastActivity = "evaluation";
			lastScore = lastEvaluation.score;
			chapterId = lastEvaluation.chapterId;
			lastChapterName = lastEvaluation.chapterName;
			loId = lastEvaluation.loId;
		}
		if (lastAssessment && lastEvaluation) {
			if (lastAssessment.lastActivity > lastEvaluation.lastActivity) {
				lastActivity = "assessment";
				lastScore = lastAssessment.score;
				chapterId = lastAssessment.chapterId;
				lastChapterName = lastAssessment.chapterName;
			} else {
				lastActivity = "evaluation";
				lastScore = lastEvaluation.score;
				chapterId = lastEvaluation.chapterId;
				loId = lastEvaluation.loId;
				lastChapterName = lastEvaluation.chapterName;
			}
		}
		if (
			chapterId === undefined ||
			!lastActivity ||
			!lastScore ||
			!lastChapterName
		) {
			const chapter = await db
				.selectFrom("chapters")
				.where("titleId", "=", titleId)
				.select(["slug as chapterSlug", "name as chapterName"])
				.orderBy("num", "asc")
				.executeTakeFirst();
			if (chapter) return { status: "needs-assessment", ...chapter };
			return { status: "no-chapter" };
		}

		const lastChapterLOs = await db
			.selectFrom("learningObjectives as lo")
			.leftJoin("latestEvaluations as e", "e.loId", "lo.id")
			.where("lo.chapterId", "=", chapterId)
			.select(["lo.id", "lo.name", "e.score as score"])
			.execute();
		const common = {
			lastActivity,
			lastScore,
			titleName,
			lastChapter: {
				id: chapterId,
				name: lastChapterName,
				los: lastChapterLOs,
			},
		};

		// find lo inside same chapter that has low score
		const lowScoreLOs = await db
			.selectFrom("learningObjectives as lo")
			.leftJoin("latestEvaluations as e", (eb) =>
				eb.onRef("e.loId", "=", "lo.id").on("e.userId", "=", session.userId),
			)
			.innerJoin("chapters as c", "c.id", "lo.chapterId")
			.where("lo.chapterId", "=", chapterId)
			.where((eb) => eb.or([eb("e.score", "<", 90), eb("e.score", "is", null)]))
			.orderBy((eb) => eb.fn.coalesce("e.score", eb.lit(0)), "asc")
			.select([
				"lo.id as loId",
				"lo.name as loName",
				"e.score as prevScore",
				"c.id as chapterId",
				"c.name as chapterName",
			])
			.execute();
		const redoLO = lowScoreLOs.find((lo) => lo.loId === loId);
		if (redoLO)
			return {
				status: "suggest-lo",
				common,
				redo: true,
				sameChapter: true,
				...redoLO,
			};

		if (lowScoreLOs[0])
			return {
				status: "suggest-lo",
				common,
				redo: false,
				sameChapter: true,
				...lowScoreLOs[0],
			};

		// find another chapter with a low lo
		const nextLO = await db
			.selectFrom("learningObjectives as lo")
			.innerJoin("latestEvaluations as e", "e.loId", "lo.id")
			.innerJoin("chapters as c", "c.id", "lo.chapterId")
			.where("lo.chapterId", "=", chapterId)
			.where("e.userId", "=", session.userId)
			.where("e.score", "<", 90)
			.where("c.titleId", "=", titleId)
			.orderBy("c.num", "asc")
			.orderBy("e.score", "asc")
			.select([
				"lo.id as loId",
				"lo.name as loName",
				"e.score as prevScore",
				"c.id as chapterId",
				"c.name as chapterName",
			])
			.executeTakeFirst();
		if (nextLO)
			return {
				status: "suggest-lo",
				common,
				redo: false,
				sameChapter: false,
				...nextLO,
			};

		// find a chapter without an assessment
		const noAssessment = await db
			.selectFrom("chapters as c")
			.leftJoin("chapterAssessments as ca", (join) =>
				join
					.onRef("ca.chapterId", "=", "c.id")
					.on("ca.userId", "=", session.userId),
			)
			.where("c.titleId", "=", titleId)
			.where("c.id", "!=", chapterId)
			.where("ca.id", "is", null)
			.orderBy("c.num", "asc")
			.select(["c.slug as chapterSlug", "c.name as chapterName"])
			.executeTakeFirst();
		if (noAssessment)
			return { status: "suggest-assessment", common, ...noAssessment };

		return { status: "all-done", common };
	});

const progressQueryOptions = (slug: string) => ({
	queryKey: ["title", slug, "progress"],
	queryFn: () => loadProgress({ data: { slug } }),
});
export const Route = createFileRoute("/title/$slug_/progress")({
	component: RouteComponent,
	loader: async ({ context: { queryClient, session }, params: { slug } }) => {
		if (!session) throw redirect({ href: "/login" });
		await queryClient.ensureQueryData(progressQueryOptions(slug));
	},
});

function RouteComponent() {
	const { slug } = Route.useParams();
	const query = useQuery(progressQueryOptions(slug));
	if (query.isLoading)
		return (
			<Layout>
				<div className="animate-spin">loading...</div>
			</Layout>
		);

	const data = query.data;
	if (!data) {
		return (
			<Layout>
				<div>Something went wrong</div>
			</Layout>
		);
	}
	if (data.status === "no-session") return <Navigate to="/login" />;
	if (data.status === "no-chapter")
		return <Navigate to="/title/$slug" params={{ slug }} />;

	return (
		<Layout title={data.common ? `${data.common.titleName} Progress` : ""}>
			{data.common && (
				<div className="my-5">
					<div>
						Congrats on finishing that {data.common.lastActivity}! Your score
						was {data.common.lastScore}.
					</div>
					<div>
						Here's how your progress on the {data.common.lastChapter.name}{" "}
						chapter is shaping up:
					</div>
					<ol>
						{data.common.lastChapter.los.map((lo) => (
							<li key={lo.id} className="flex items-center">
								<Link to="/lesson/$loId" params={{ loId: lo.id }}>
									{lo.name}
								</Link>
								{lo.score && lo.score >= 90 && (
									<svg width="18" height="17" viewBox="0 0 18 17" fill="none">
										<title>check</title>
										<path
											d="M4.04654 8.30516L7.48577 12.1362L14.5975 5.24812"
											stroke="black"
											strokeWidth="1.33"
											strokeLinecap="round"
											strokeLinejoin="round"
										/>
									</svg>
								)}
								{lo.score && lo.score < 90 && (
									<div className="text-red-700">x</div>
								)}
							</li>
						))}
					</ol>
				</div>
			)}
			{data.status === "needs-assessment" && (
				<Link
					to="/title/$titleSlug/chapter/$chapterSlug"
					params={{ titleSlug: slug, chapterSlug: data.chapterSlug }}
				>
					You should begin by assessing your knowledge about {data.chapterName}.
				</Link>
			)}
			{data.status === "suggest-assessment" && (
				<div>
					{data.common.lastActivity === "assessment" && (
						<div>
							It looks like you already understand the learning objectives in
							chapter.
						</div>
					)}
					{data.common.lastActivity === "evaluation" && (
						<div>
							It looks you've learned all about the learning objectives in
							chapter.
						</div>
					)}
					<div>
						The next chapter to work on is{" "}
						<Link
							to="/title/$titleSlug/chapter/$chapterSlug"
							params={{ titleSlug: slug, chapterSlug: data.chapterSlug }}
						>
							{data.chapterName}
						</Link>
						.
					</div>
				</div>
			)}
			{data.status === "suggest-lo" && (
				<div>
					{data.common.lastActivity === "assessment" && (
						<div>We've assessed your knowledge.</div>
					)}
					{data.redo ? (
						<div>
							Your score on that last evaluation wasn't great. You should
							probably{" "}
							<Link to="/lesson/$loId" params={{ loId: data.loId }}>
								try it again.
							</Link>
							.
						</div>
					) : data.sameChapter ? (
						<div>
							Great job! The next learning objective is{" "}
							<Link to="/lesson/$loId" params={{ loId: data.loId }}>
								{data.loName}
							</Link>
							.
						</div>
					) : (
						<div>
							Great job! You've learned what you need to for the{" "}
							{data.common.lastChapter.name} chapter. Let's go back to the{" "}
							{data.chapterName} chapter and work on{" "}
							<Link to="/lesson/$loId" params={{ loId: data.loId }}>
								{data.loName}
							</Link>
							.
						</div>
					)}
				</div>
			)}
			{data.status === "all-done" && (
				<div>
					Great job! You've learned everything you need to and are ready to take
					the test! Check out these flashcards to review the material.
				</div>
			)}
		</Layout>
	);
}
