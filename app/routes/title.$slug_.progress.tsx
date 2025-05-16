import { useQuery } from "@tanstack/react-query";
import {
	Link,
	Navigate,
	createFileRoute,
	redirect,
} from "@tanstack/react-router";
import Layout from "../components/Layout";
import { progressQueryOptions } from "../lib/queries";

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
								<Link
									to="/lesson/$loId"
									params={{ loId: lo.id }}
									className="text-blue-600 underline"
								>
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
					className="text-blue-600 underline"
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
							className="text-blue-600 underline"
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
							<Link
								to="/lesson/$loId"
								params={{ loId: data.loId }}
								className="text-blue-600 underline"
							>
								try it again.
							</Link>
							.
						</div>
					) : data.sameChapter ? (
						<div>
							Great job! The next learning objective is{" "}
							<Link
								to="/lesson/$loId"
								params={{ loId: data.loId }}
								className="text-blue-600 underline"
							>
								{data.loName}
							</Link>
							.
						</div>
					) : (
						<div>
							Great job! You've learned what you need to for the{" "}
							{data.common.lastChapter.name} chapter. Let's go back to the{" "}
							{data.chapterName} chapter and work on{" "}
							<Link
								to="/lesson/$loId"
								params={{ loId: data.loId }}
								className="text-blue-600 underline"
							>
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
