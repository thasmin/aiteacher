import * as Dialog from "@radix-ui/react-dialog";
import { Link } from "@tanstack/react-router";
import clsx from "clsx";
import type { SqlBool } from "kysely";
import { AnimatePresence, motion } from "motion/react";
import type React from "react";
import { useEffect, useState } from "react";
import { stripedBorderStyle } from "../lib/clientUtils";
import { ArrowIcon, CheckIcon } from "../lib/icons";

const useIsMobile = () => {
	const [isMobile, setIsMobile] = useState<boolean>(false);
	useEffect(() => {
		const handleResize = () => setIsMobile(window.innerWidth < 768);
		handleResize();
		window.addEventListener("resize", handleResize);
		return () => window.removeEventListener("resize", handleResize);
	}, []);
	return isMobile;
};

interface Props {
	session: { isAnonymous: boolean } | null;
	chapter: {
		id: number;
		num: number;
		slug: string;
		name: string;
		description: string;
		titleSlug: string;
		score: number | null;
		tookAssessment: SqlBool;
		hasAccess: boolean;
		los: {
			id: number;
			name: string;
			score: number | null;
		}[];
	};
	sourceRect: DOMRect | null;
	onShowPaywall: () => void;
	titleColor?: string;
}
const TitlePopupContent: React.FC<Props> = ({
	session,
	chapter,
	sourceRect,
	onShowPaywall,
	titleColor = "#3B82F6",
}) => {
	const isMobile = useIsMobile();

	const cardWidth = !sourceRect
		? 0
		: isMobile
			? window.innerWidth - 4 * 16 // 100% - 4rem
			: Math.max(
					window.innerHeight * 0.75,
					(window.innerHeight * 0.75 * sourceRect.width) / sourceRect.height,
				);

	const cardInitial = sourceRect
		? {
				top: sourceRect.top,
				left: sourceRect.left,
				width: cardWidth,
				height: "50%",
				borderRadius: "2rem",
			}
		: {};
	const card = !sourceRect
		? {
				initial: cardInitial,
				animate: {},
			}
		: isMobile
			? {
					initial: cardInitial,
					animate: {
						top: "50%",
						left: "50%",
						width: cardWidth,
						height: "80%",
						translateX: "-50%",
						translateY: "-50%",
						rotate: -2,
						borderRadius: "3rem",
					},
				}
			: {
					initial: cardInitial,
					animate: {
						top: "50%",
						left: "50%",
						width: cardWidth,
						height: "75%",
						translateX: "-50%",
						translateY: "-50%",
						rotate: -2,
						borderRadius: "3rem",
					},
				};

	const status = chapter.los.every((lo) => lo.score && lo.score >= 90)
		? "complete"
		: chapter.los.some((lo) => lo.score)
			? "in-progress"
			: "not-started";
	const nextStep =
		status === "not-started"
			? "Assess your knowledge"
			: status === "complete"
				? "All done!"
				: chapter.los.some((lo) => lo.score !== null && lo.score < 90)
					? "Fill in your knowledge gaps"
					: "Learn some lessons";
	return (
		<AnimatePresence>
			{sourceRect && (
				<motion.div
					className="fixed z-30 p-2.5 rounded-4xl"
					style={stripedBorderStyle(titleColor)}
					key={chapter.id}
					initial={card.initial}
					animate={card.animate}
					exit={card.initial}
				>
					<div
						style={{ width: cardWidth }}
						className="max-w-full bg-white rounded-[2.5rem] w-full h-full border border-gray-200 px-10 py-10 flex flex-col gap-4 overflow-scroll"
					>
						{chapter.score && (
							<div
								className={clsx(
									{
										"bg-[#EEFFCB]": status === "complete",
										"bg-[#78D8FF]": status === "in-progress",
									},
									"absolute top-3 right-3 w-12 h-12 rounded-full text-4xl flex items-center justify-center",
								)}
							>
								{status === "complete" && (
									<svg className="w-8 h-8 fill-none" viewBox="0 0 24 24">
										<path
											d="M6 12.5L10 16.5L18 8.5"
											stroke="currentColor"
											strokeWidth="2"
											strokeLinecap="round"
											strokeLinejoin="round"
										/>
									</svg>
								)}
								{status === "in-progress" && (
									<svg className="w-8 h-8 fill-none" viewBox="0 0 24 24">
										<path
											d="M12 5v10 M8 15l4 4 4-4"
											stroke="currentColor"
											strokeWidth="2"
											strokeLinecap="round"
										/>
									</svg>
								)}
							</div>
						)}
						<div className="text">Chapter {chapter.num}</div>
						<div className="font-semibold text-2xl">{chapter.name}</div>
						<div>{chapter.description}</div>
						<div className="text-sm font-light">Next step: {nextStep}</div>
						<div className="mt-2 flex flex-col gap-2">
							<strong className="mt-2 text-lg">Learning Objectives</strong>
							<ol className="flex flex-col gap-2 list-decimal">
								{chapter.los.map((lo) => (
									<li key={lo.id} className="list-item">
										<div className="flex gap-1 justify-between items-center text-sm">
											<div>{lo.name}</div>
											<div className="bg-white rounded w-8 h-8 flex items-center justify-center">
												{(lo.score ?? 0) >= 90 && <CheckIcon />}
											</div>
										</div>
									</li>
								))}
							</ol>
						</div>
					</div>

					<div className="absolute -bottom-3.5 left-0 right-0 py-1 mx-15 text-white text-xl flex justify-center">
						{session && !session.isAnonymous && chapter.hasAccess && (
							<Link
								className="bg-black rounded-full text-center flex gap-2 items-center justify-center px-6 md:px-10"
								to={"/certification/$titleSlug/chapter/$chapterSlug"}
								params={{
									titleSlug: chapter.titleSlug,
									chapterSlug: chapter.slug,
								}}
							>
								Start
								<ArrowIcon />
							</Link>
						)}
						{!session && (
							<Link
								className="bg-black rounded-full text-center flex gap-2 items-center justify-center px-6 md:px-10"
								to="/login"
								search={{
									back: `/certification/${chapter.titleSlug}/chapter/${chapter.slug}`,
								}}
							>
								Login
							</Link>
						)}
						{session?.isAnonymous && !chapter.hasAccess && (
							<Link
								to="/login"
								search={{ back: `/certification/${chapter.titleSlug}` }}
								className="bg-black rounded-full text-center flex gap-2 items-center justify-center px-6 md:px-10"
							>
								Upgrade
							</Link>
						)}
						{session && !session.isAnonymous && !chapter.hasAccess && (
							<Dialog.Close
								type="button"
								onClick={onShowPaywall}
								className="bg-black rounded-full text-center flex gap-2 items-center justify-center px-6 md:px-10"
							>
								Unlock
							</Dialog.Close>
						)}
					</div>
				</motion.div>
			)}
		</AnimatePresence>
	);
};

export default TitlePopupContent;
