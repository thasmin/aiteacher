import * as Dialog from "@radix-ui/react-dialog";
import { Link } from "@tanstack/react-router";
import clsx from "clsx";
import { AnimatePresence, motion } from "framer-motion";
import type { SqlBool } from "kysely";
import type React from "react";
import { useEffect, useRef, useState } from "react";
import { ArrowIcon, CheckIcon, NoCheckIcon } from "../lib/icons";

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
	hasSession: boolean;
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
}
const TitlePopupContent: React.FC<Props> = ({
	hasSession,
	chapter,
	sourceRect,
	onShowPaywall,
}) => {
	const isMobile = useIsMobile();
	const lastDimensions = useRef<{ rectWidth: number; cardWidth: number }>({
		rectWidth: 0,
		cardWidth: 0,
	});

	const cardWidth = !sourceRect
		? 0
		: isMobile
			? window.innerWidth - 4 * 16 - 80 // 100% - 4rem - fudge for rotation
			: (window.innerHeight * 0.75 * sourceRect.width) / sourceRect.height;
	if (sourceRect)
		lastDimensions.current = { rectWidth: sourceRect.width, cardWidth };

	// note left is card right - 25px for overlap and rotation fudge
	const noteLeftFull = `calc(50% - ${lastDimensions.current.rectWidth * 1.5}px + ${lastDimensions.current.cardWidth}px - 25px)`;
	const postIt = isMobile
		? {
				initial: {
					top: "100%",
					left: "10%",
					scale: 0.5,
				},
				animate: {
					top: "calc(100% - 250px - 2rem)",
					left: "calc(50% - 125px)",
					scale: 1,
					rotate: 2,
				},
			}
		: {
				initial: {
					top: "0%",
					left: noteLeftFull,
					scale: 0.5,
				},
				animate: {
					top: "35%",
					left: noteLeftFull,
					scale: 1,
					rotate: 2,
				},
				exit: {
					top: "100%",
					left: noteLeftFull,
					scale: 1,
					rotate: 0,
				},
			};

	const cardInitial = sourceRect
		? {
				top: sourceRect.top,
				left: sourceRect.left,
				width: sourceRect.width,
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
						top: "6rem",
						left: "2rem",
						width: window.innerWidth - 4 * 16, // 100% - 4rem
						height: "60%",
						rotate: -2,
						borderRadius: "3rem",
					},
				}
			: {
					initial: cardInitial,
					animate: {
						top: "12.5%",
						left: `calc(50% - ${sourceRect.width * 1.5}px)`,
						width: cardWidth,
						height: "75%",
						rotate: -2,
						borderRadius: "3rem",
					},
				};

	const status = chapter.los.every((lo) => lo.score && lo.score >= 90)
		? "complete"
		: chapter.los.some((lo) => lo.score)
			? "in-progress"
			: "not-started";
	return (
		<>
			<AnimatePresence>
				{sourceRect && (
					<motion.div
						className="bg-[#FFFD84] fixed p-3 w-[250px] h-[250px] z-40 flex flex-col gap-3 tracking-tight rounded-xl"
						initial={postIt.initial}
						animate={postIt.animate}
						exit={postIt.exit}
					>
						<strong>To do:</strong>
						<div className="flex gap-1 items-center">
							<div className="bg-white rounded w-5 h-5 flex items-center justify-center">
								{chapter.tookAssessment ? <CheckIcon /> : <NoCheckIcon />}
							</div>
							<div>Assess your knowledge</div>
						</div>
						<div className="flex gap-1 items-center">
							<div className="bg-white rounded w-5 h-5 flex items-center justify-center">
								{chapter.los.some((lo) => lo.score !== null) ? (
									<CheckIcon />
								) : (
									<NoCheckIcon />
								)}
							</div>
							<div>Learn some lessons</div>
						</div>
						<div className="flex gap-1 items-center">
							<div className="bg-white rounded w-5 h-5 flex items-center justify-center">
								{chapter.los.every((lo) => lo.score && lo.score >= 90) ? (
									<CheckIcon />
								) : (
									<NoCheckIcon />
								)}
							</div>
							<div>Fill in your knowledge gaps</div>
						</div>
						{chapter.hasAccess && (
							<Link
								className="absolute -bottom-5 left-0 right-0 py-1 mx-15 text-white bg-black rounded-full text-center text-xl flex gap-2 items-center justify-center"
								to={"/title/$titleSlug/chapter/$chapterSlug"}
								params={{
									titleSlug: chapter.titleSlug,
									chapterSlug: chapter.slug,
								}}
							>
								Start
								<ArrowIcon />
							</Link>
						)}
						{!hasSession && (
							<Link
								className="absolute -bottom-5 left-0 right-0 py-1 mx-15 text-white bg-black rounded-full text-center text-xl flex gap-2 items-center justify-center"
								to={"/login"}
								search={{
									back: `/title/${chapter.titleSlug}/chapter/${chapter.slug}`,
								}}
							>
								Login
							</Link>
						)}
						{hasSession && !chapter.hasAccess && (
							<Dialog.Close
								type="button"
								onClick={onShowPaywall}
								className="absolute -bottom-5 left-0 right-0 py-1 mx-15 text-white bg-black rounded-full text-center text-xl flex gap-2 items-center justify-center"
							>
								Unlock
							</Dialog.Close>
						)}
					</motion.div>
				)}
			</AnimatePresence>

			<AnimatePresence>
				{sourceRect && (
					<motion.div
						key={chapter.id}
						className="fixed bg-white pointer-events-none z-30 px-10 py-10 overflow-hidden"
						initial={card.initial}
						animate={card.animate}
						exit={card.initial}
					>
						<div style={{ width: cardWidth }} className="max-w-full">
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
							<div className="mt-4 text">{chapter.description}</div>
							<div className="flex flex-col gap-3 mt-8">
								{chapter.los.map((lo) => (
									<div
										key={lo.id}
										className="flex gap-1 justify-between items-center text-sm"
									>
										<div>{lo.name}</div>
										<div className="bg-white rounded w-8 h-8 flex items-center justify-center">
											{(lo.score ?? 0) > 90 && <CheckIcon />}
										</div>
									</div>
								))}
							</div>
						</div>
					</motion.div>
				)}
			</AnimatePresence>
		</>
	);
};

export default TitlePopupContent;
