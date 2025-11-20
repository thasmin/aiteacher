import { Link } from "@tanstack/react-router";
import FeedbackButton from "./FeedbackButton";
import PageFooter from "./PageFooter";
import PageHeader from "./PageHeader";

interface Props {
	title?: React.ReactNode;
	backTo?:
		| "/certifications"
		| `/certification/${string}`
		| `/certification/${string}/progress`;
	hideFeedback?: boolean;
	children: React.ReactNode;
}
const Layout = ({
	title,
	backTo,
	hideFeedback,
	children,
}: Props) => {
	return (
		<div className="bg-[url(/header-bg.svg)] bg-no-repeat bg-[length:100%_auto]">
			<PageHeader />
			<div className="relative max-w-6xl mx-auto min-h-12 flex items-center justify-center text-[#001726] px-4 sm:px-0">
				{typeof title === "string" ? (
					<div className="text-2xl font-semibold tracking-tight text-center">
						{title}
					</div>
				) : (
					<div className="text-2xl">{title}</div>
				)}
				{backTo && (
					<div className="absolute top-0 right-4 sm:right-auto sm:left-0">
						<Link
							to={backTo as string}
							viewTransition
							className="rounded-xl bg-[#FDFDFD] p-2 flex items-center justify-center"
							aria-label="Go back"
						>
							<svg className="w-6 h-6 fill-none" viewBox="0 0 25 24">
								<path
									d="M11.1664 19L4.49976 12M4.49976 12L11.1664 5M4.49976 12L20.4998 12"
									className="stroke-black stroke-2"
									strokeLinecap="round"
								/>
							</svg>
						</Link>
					</div>
				)}
			</div>
			<main className="relative p-2 md:p-4 flex-1 max-w-full md:max-w-5xl mx-auto">
				{children}
			</main>
			{!hideFeedback && <FeedbackButton />}
			<PageFooter />
		</div>
	);
};

export default Layout;
