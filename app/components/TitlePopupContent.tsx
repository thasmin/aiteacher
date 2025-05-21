import * as Dialog from "@radix-ui/react-dialog";
import { Link } from "@tanstack/react-router";
import { AnimatePresence, motion } from "framer-motion";
import type React from "react";
import { scoreToGrade } from "../lib/clientUtils";
import { ArrowIcon, CheckIcon, LockIcon, NoCheckIcon } from "../lib/icons";

interface Props {
	chapter: {
		id: number;
		num: number;
		slug: string;
		name: string;
		description: string;
		titleSlug: string;
		score: number | null;
		hasAccess: boolean;
		los: {
			id: number;
			name: string;
			hasEvaluation: boolean;
		}[];
	};
	sourceRect: DOMRect | null;
	onShowPaywall: () => void;
}
const TitlePopupContent: React.FC<Props> = ({
	chapter,
	sourceRect,
	onShowPaywall,
}) => {
	const noteLeft = `calc(50% + ${
		(window.innerHeight * 0.75 * 200) / 300 / 4
	}px)`;
	return (
		<>
			<div className="relative">
				<AnimatePresence>
					<motion.div
						className="bg-[#FFFD84] fixed p-3 rotate-6 w-[250px] h-[250px] z-40 flex flex-col gap-3 tracking-tight rounded-xl"
						initial={{
							top: "100%",
							left: noteLeft,
							scale: 0.5,
						}}
						animate={{
							top: "35%",
							left: noteLeft,
							scale: 1,
						}}
						exit={{
							top: "100%",
							left: noteLeft,
							scale: 0.5,
						}}
					>
						<strong>To do:</strong>
						<div className="flex gap-1 items-center">
							{chapter.score ? <CheckIcon /> : <NoCheckIcon />}
							<div>Assess your knowledge</div>
						</div>
						<div className="flex gap-1 items-center">
							<NoCheckIcon />
							<div>Take a practice test</div>
						</div>
						<div className="flex gap-1 items-center">
							{chapter.hasAccess ? <NoCheckIcon /> : <LockIcon />}
							<div>Fix your knowledge</div>
						</div>
						<div className="flex gap-1 items-center">
							{chapter.hasAccess ? <NoCheckIcon /> : <LockIcon />}
							<div>The other thing</div>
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
						{!chapter.hasAccess && (
							<Dialog.Close
								type="button"
								onClick={onShowPaywall}
								className="absolute -bottom-5 left-0 right-0 py-1 mx-15 text-white bg-black rounded-full text-center text-xl flex gap-2 items-center justify-center"
							>
								Unlock
							</Dialog.Close>
						)}
					</motion.div>
				</AnimatePresence>
			</div>

			{sourceRect && (
				<motion.div
					key={chapter.id}
					className="fixed bg-white pointer-events-none z-30 px-10 py-10 overflow-hidden"
					initial={{
						top: sourceRect.top,
						left: sourceRect.left,
						width: sourceRect.width,
						height: "50%",
						borderRadius: "2rem",
					}}
					animate={{
						top: "12.5%",
						left: `calc(50% - ${sourceRect.width}px)`,
						width:
							(window.innerHeight * 0.75 * sourceRect.width) /
							sourceRect.height,
						height: "75%",
						rotate: -5,
						borderRadius: "3rem",
					}}
					exit={{
						top: sourceRect.top,
						left: sourceRect.left,
						width: sourceRect.width,
						height: `${sourceRect.height / window.innerHeight}%`,
						borderRadius: "2rem",
						opacity: 0,
					}}
				>
					<div
						style={{
							width: `calc(${(window.innerHeight * 0.6 * sourceRect.width) / sourceRect.height}px - 1.25rem)`,
						}}
					>
						{chapter.score && (
							<div className="absolute top-2 right-2 w-20 h-20 rounded-full text-4xl bg-[#EEFFCB] flex items-center justify-center">
								{scoreToGrade(+chapter.score)}
							</div>
						)}
						<div className="text">Chapter {chapter.num}</div>
						<div className="font-semibold text-lg">{chapter.name}</div>
						<div className="mt-4 text">{chapter.description}</div>
						<div className="flex flex-col gap-3 mt-8">
							{chapter.los.map((lo) => (
								<div
									key={lo.id}
									className="flex gap-1 justify-between items-center text-sm"
								>
									<div>{lo.name}</div>
									{lo.hasEvaluation && <CheckIcon />}
								</div>
							))}
						</div>
					</div>
				</motion.div>
			)}
		</>
	);
};

export default TitlePopupContent;
