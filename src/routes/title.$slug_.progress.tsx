import { useQuery } from "@tanstack/react-query";
import {
	Link,
	Navigate,
	createFileRoute,
	redirect,
} from "@tanstack/react-router";
import clsx from "clsx";
import { useState } from "react";
import Layout from "../components/Layout";
import LoadingModal from "../components/LoadingModal";
import Paywall from "../components/Paywall";
import { scoreBG } from "../lib/clientUtils";
import { useTRPC } from "../trpc/react";

interface LOLinkProps {
	titleSlug: string;
	chapterSlug: string;
	loSlug: string;
	hasAccess: boolean;
	className: string;
	onShowPaywall: () => void;
}
const LOLink: React.FC<React.PropsWithChildren<LOLinkProps>> = ({
	titleSlug,
	chapterSlug,
	loSlug,
	hasAccess,
	className,
	onShowPaywall,
	children,
}) => {
	if (hasAccess)
		return (
			<Link
				to="/title/$titleSlug/chapter/$chapterSlug/lesson/$loSlug"
				params={{ titleSlug, chapterSlug, loSlug }}
				className={className}
			>
				{children}
			</Link>
		);
	return (
		<button type="button" className={className} onClick={onShowPaywall}>
			{children}
		</button>
	);
};

export const Route = createFileRoute("/title/$slug_/progress")({
	component: RouteComponent,
	loader: async ({
		context: { queryClient, session, trpc },
		params: { slug },
		location,
	}) => {
		if (!session)
			throw redirect({ to: "/login", search: { back: location.pathname } });
		await queryClient.ensureQueryData(
			trpc.titles.progress.queryOptions({ slug }),
		);
	},
});

function RouteComponent() {
	const trpc = useTRPC();
	const [showPaywall, setShowPaywall] = useState(false);

	const { slug } = Route.useParams();
	const query = useQuery(trpc.titles.progress.queryOptions({ slug }));

	if (query.isLoading)
		return (
			<Layout>
				<LoadingModal show={true} />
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
	if (data.status === "no-chapter")
		return <Navigate to="/title/$slug" params={{ slug }} />;

	return (
		<Layout title={data.common ? `${data.common.titleName} Progress` : ""}>
			<Paywall show={showPaywall} onClose={() => setShowPaywall(false)} />

			{data.common && (
				<div className="max-w-3xl mx-auto">
					<div className="rounded-3xl bg-white p-6 mb-6 shadow-md">
						<div className="text-xl font-bold mb-3">
							{data.common.lastActivity === "assessment"
								? "Assessment"
								: "Evaluation"}{" "}
							Complete!
						</div>
						<div className="flex items-center mb-4">
							<div
								className={clsx(
									scoreBG(data.common.lastScore),
									"text-black font-bold rounded-full w-16 h-16 flex items-center justify-center text-2xl mr-4",
								)}
							>
								{(data.common.lastScore / 10).toFixed(0)}
							</div>
							<div className="text-lg">
								Congrats on finishing that{" "}
								{data.common.lastActivity.replace(
									"assessment",
									"chapter assessment",
								)}
								!
							</div>
						</div>

						<div className="text-lg font-medium mb-3">
							Your progress on the {data.common.lastChapter.name} chapter:
						</div>

						<ul className="space-y-3">
							{data.common.lastChapter.los.map((lo) => (
								<li
									key={lo.id}
									className="flex items-center p-3 bg-[#F9F9F9] rounded-xl hover:bg-[#F3F3F3] transition-colors"
								>
									<div className="mr-3">
										{lo.score && lo.score >= 90 ? (
											<div
												className={clsx(
													scoreBG(lo.score),
													"rounded-full w-10 h-10 flex items-center justify-center",
												)}
											>
												<svg
													width="18"
													height="17"
													viewBox="0 0 18 17"
													fill="none"
												>
													<title>check</title>
													<path
														d="M4.04654 8.30516L7.48577 12.1362L14.5975 5.24812"
														stroke="black"
														strokeWidth="1.33"
														strokeLinecap="round"
														strokeLinejoin="round"
													/>
												</svg>
											</div>
										) : lo.score ? (
											<div
												className={clsx(
													scoreBG(lo.score),
													"rounded-full w-10 h-10 flex items-center justify-center text-lg font-medium",
												)}
											>
												{(lo.score / 10).toFixed(0)}
											</div>
										) : (
											<div className="bg-[#F1F1F1] rounded-full w-10 h-10 flex items-center justify-center">
												<div className="rounded-full w-2 h-2 bg-[#8B9296]" />
											</div>
										)}
									</div>
									<LOLink
										titleSlug={slug}
										chapterSlug={data.common.lastChapter.slug}
										loSlug={lo.slug}
										hasAccess={data.common.lastChapter.hasAccess}
										className="font-medium hover:underline"
										onShowPaywall={() => setShowPaywall(true)}
									>
										{lo.name}
									</LOLink>
								</li>
							))}
						</ul>
					</div>
				</div>
			)}
			{data.status === "needs-assessment" && (
				<div className="max-w-3xl mx-auto">
					<div className="rounded-3xl bg-white p-6 shadow-md">
						<div className="text-xl font-bold mb-4">
							Ready to start learning?
						</div>
						<div className="mb-6 text-lg">
							You should begin by assessing your knowledge about{" "}
							{data.chapterName}.
						</div>
						<Link
							className="px-5 py-3 bg-black text-white rounded-full inline-flex items-center gap-2"
							to="/title/$titleSlug/chapter/$chapterSlug"
							params={{ titleSlug: slug, chapterSlug: data.chapterSlug }}
						>
							Start Assessment
							<svg className="w-5 h-5 fill-none" viewBox="0 0 25 26">
								<title>Arrow right</title>
								<path
									d="M14.1128 6.30966L20.5311 13.5381M20.5311 13.5381L13.6242 20.3011M20.5311 13.5381L4.54086 12.9797"
									stroke="white"
									strokeWidth="2"
									strokeLinecap="round"
									strokeLinejoin="round"
								/>
							</svg>
						</Link>
					</div>
				</div>
			)}
			{data.status === "suggest-assessment" && (
				<div className="max-w-3xl mx-auto">
					<div className="rounded-3xl bg-white p-6 shadow-md">
						<div className="text-xl font-bold mb-4">Chapter Complete!</div>

						{data.common.lastActivity === "assessment" && (
							<div className="mb-4 text-lg">
								Great job! It looks like you already understand the learning
								objectives in this chapter.
							</div>
						)}

						{data.common.lastActivity === "evaluation" && (
							<div className="mb-4 text-lg">
								Great job! You've learned all about the learning objectives in
								this chapter.
							</div>
						)}

						<div className="p-4 bg-[#F9F9F9] rounded-xl mb-6">
							<div className="text-lg mb-2">Next chapter:</div>
							<div className="text-xl font-medium">{data.chapterName}</div>
						</div>

						<Link
							className="px-5 py-3 bg-black text-white rounded-full inline-flex items-center gap-2"
							to="/title/$titleSlug/chapter/$chapterSlug"
							params={{ titleSlug: slug, chapterSlug: data.chapterSlug }}
						>
							Start Chapter
							<svg className="w-5 h-5 fill-none" viewBox="0 0 25 26">
								<title>Arrow right</title>
								<path
									d="M14.1128 6.30966L20.5311 13.5381M20.5311 13.5381L13.6242 20.3011M20.5311 13.5381L4.54086 12.9797"
									stroke="white"
									strokeWidth="2"
									strokeLinecap="round"
									strokeLinejoin="round"
								/>
							</svg>
						</Link>
					</div>
				</div>
			)}
			{data.status === "suggest-lo" && (
				<div className="max-w-3xl mx-auto">
					<div className="rounded-3xl bg-white p-6 shadow-md">
						{data.common.lastActivity === "assessment" && (
							<div className="text-xl font-bold mb-4">Assessment Complete</div>
						)}

						{data.common.lastActivity === "evaluation" && (
							<div className="text-xl font-bold mb-4">Evaluation Complete</div>
						)}

						{data.redo ? (
							<div className="mb-6">
								<div className="p-4 bg-[#FFE8E8] rounded-xl mb-4">
									<div className="text-lg">
										Your score on that last evaluation wasn't great. You should
										try it again.
									</div>
								</div>

								<LOLink
									titleSlug={slug}
									chapterSlug={data.chapterSlug}
									loSlug={data.loSlug}
									hasAccess={data.hasAccess}
									className="px-5 py-3 bg-black text-white rounded-full inline-flex items-center gap-2"
									onShowPaywall={() => setShowPaywall(true)}
								>
									Try Again
									<svg className="w-5 h-5 fill-none" viewBox="0 0 25 26">
										<title>Arrow right</title>
										<path
											d="M14.1128 6.30966L20.5311 13.5381M20.5311 13.5381L13.6242 20.3011M20.5311 13.5381L4.54086 12.9797"
											stroke="white"
											strokeWidth="2"
											strokeLinecap="round"
											strokeLinejoin="round"
										/>
									</svg>
								</LOLink>
							</div>
						) : data.sameChapter ? (
							<div className="mb-6">
								<div className="mb-4 text-lg">
									Great job! You're making excellent progress.
								</div>

								<div className="p-4 bg-[#F9F9F9] rounded-xl mb-4">
									<div className="text-lg mb-2">Next learning objective:</div>
									<LOLink
										titleSlug={slug}
										chapterSlug={data.chapterSlug}
										loSlug={data.loSlug}
										hasAccess={data.hasAccess}
										className="text-xl font-medium"
										onShowPaywall={() => setShowPaywall(true)}
									>
										{data.loName}
									</LOLink>
								</div>

								<LOLink
									titleSlug={slug}
									chapterSlug={data.chapterSlug}
									loSlug={data.loSlug}
									hasAccess={data.hasAccess}
									className="px-5 py-3 bg-black text-white rounded-full inline-flex items-center gap-2"
									onShowPaywall={() => setShowPaywall(true)}
								>
									Start Learning
									<svg className="w-5 h-5 fill-none" viewBox="0 0 25 26">
										<title>Arrow right</title>
										<path
											d="M14.1128 6.30966L20.5311 13.5381M20.5311 13.5381L13.6242 20.3011M20.5311 13.5381L4.54086 12.9797"
											stroke="white"
											strokeWidth="2"
											strokeLinecap="round"
											strokeLinejoin="round"
										/>
									</svg>
								</LOLink>
							</div>
						) : (
							<div className="mb-6">
								<div className="mb-4 text-lg">
									Great job! You've learned what you need to for the{" "}
									{data.common.lastChapter.name} chapter.
								</div>

								<div className="p-4 bg-[#F9F9F9] rounded-xl mb-4">
									<div className="text-lg mb-2">
										Returning to the {data.chapterName} chapter to work on:
									</div>
									<div className="text-xl font-medium">{data.loName}</div>
								</div>

								<LOLink
									titleSlug={slug}
									chapterSlug={data.chapterSlug}
									loSlug={data.loSlug}
									hasAccess={data.hasAccess}
									className="px-5 py-3 bg-black text-white rounded-full inline-flex items-center gap-2"
									onShowPaywall={() => setShowPaywall(true)}
								>
									Continue Learning
									<svg className="w-5 h-5 fill-none" viewBox="0 0 25 26">
										<title>Arrow right</title>
										<path
											d="M14.1128 6.30966L20.5311 13.5381M20.5311 13.5381L13.6242 20.3011M20.5311 13.5381L4.54086 12.9797"
											stroke="white"
											strokeWidth="2"
											strokeLinecap="round"
											strokeLinejoin="round"
										/>
									</svg>
								</LOLink>
							</div>
						)}
					</div>
				</div>
			)}
			{data.status === "all-done" && (
				<div className="max-w-3xl mx-auto">
					<div className="rounded-3xl bg-white p-6 shadow-md">
						<div className="text-xl font-bold mb-4">Course Complete! 🎉</div>
						<div className="mb-6 text-lg">
							Congratulations! You've learned everything you need to and are
							ready to take the test!
						</div>

						<Link
							to="/title/$slug"
							params={{ slug }}
							className="px-5 py-3 bg-black text-white rounded-full inline-flex items-center gap-2"
						>
							Return to Course
							<svg className="w-5 h-5 fill-none" viewBox="0 0 25 26">
								<title>Arrow right</title>
								<path
									d="M14.1128 6.30966L20.5311 13.5381M20.5311 13.5381L13.6242 20.3011M20.5311 13.5381L4.54086 12.9797"
									stroke="white"
									strokeWidth="2"
									strokeLinecap="round"
									strokeLinejoin="round"
								/>
							</svg>
						</Link>
					</div>
				</div>
			)}
		</Layout>
	);
}
