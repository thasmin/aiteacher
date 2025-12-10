interface FreeBannerProps {
	onFeedbackClick: () => void;
}

export default function FreeBanner({ onFeedbackClick }: FreeBannerProps) {
	return (
		<div className="mb-4 p-3 md:p-4 bg-gradient-to-r from-blue-50 to-sky-50 border border-blue-200 rounded-xl md:rounded-2xl">
			<div className="flex items-start gap-2 md:gap-3">
				<div className="flex-shrink-0 mt-0.5">
					<svg
						className="w-4 h-4 md:w-5 md:h-5 text-sky"
						fill="currentColor"
						viewBox="0 0 20 20"
					>
						<path
							fillRule="evenodd"
							d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z"
							clipRule="evenodd"
						/>
					</svg>
				</div>
				<div className="flex-1 min-w-0">
					<p className="text-xs md:text-sm text-gray-700 leading-relaxed">
						The first chapter is free! We hope you like it enough to continue
						using the system when you're done.{" "}
						<button
							type="button"
							onClick={onFeedbackClick}
							className="text-sky hover:text-sky-dark font-medium underline underline-offset-2 transition-colors"
						>
							Give us feedback
						</button>{" "}
						to let us know how we're doing.
					</p>
				</div>
			</div>
		</div>
	);
}
