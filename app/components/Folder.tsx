import clsx from "clsx";
import type React from "react";

interface Props {
	label?: string;
	tag?: string;
	className?: string;
	colorClassName: string;
	viewTransitionName?: string;
}
const Folder: React.FC<Props> = ({
	label,
	tag,
	className,
	viewTransitionName,
	colorClassName,
}) => {
	return (
		<div
			className={clsx(
				className,
				"w-[160px] md:w-[200px] h-[240px] md:h-[300px] isolate relative flex flex-col justify-end",
			)}
		>
			<svg
				className="absolute w-[160px] md:w-[200px] h-[240px] md:h-[300px] fill-none"
				style={{
					filter: "drop-shadow(0px 0px 10px rgba(0, 0, 0, 0.1))",
					viewTransitionName,
				}}
				viewBox="0 0 200 300"
			>
				<title>folder</title>
				<path
					d="M195.745 0C198.095 0.000241949 200 1.90508 200 4.25488V85.1064C190.599 85.1064 182.979 92.7273 182.979 102.128V197.872C182.979 207.273 190.599 214.894 200 214.894V295.745C200 298.095 198.095 300 195.745 300H25.5322C11.4313 300 0 288.569 0 274.468V25.5322C0 11.4313 11.4313 0 25.5322 0H195.745Z"
					className={colorClassName}
				/>
			</svg>
			<div className="m-5 flex flex-col gap-2 z-20">
				{tag && <div className="text-xs tracking-tight">{tag}</div>}
				<div className="tracking-tight font-semibold text-sm">{label}</div>
			</div>
		</div>
	);
};

export default Folder;
