import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Link } from "@tanstack/react-router";
import FeedbackButton from "./FeedbackButton";
import PageFooter from "./PageFooter";
import PageHeader from "./PageHeader";

interface Props {
	title?: React.ReactNode;
	icons?: "todo" | "titles" | "account" | "search";
	backTo?:
		| "/certifications"
		| `/certification/${string}`
		| `/certification/${string}/progress`;
	hideFeedback?: boolean;
	children: React.ReactNode;
}
const Layout = ({
	title,
	icons = "todo",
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
				<div className="absolute top-0 right-4 sm:right-auto sm:left-0">
					{backTo && (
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
					)}
					{!backTo && (
						<DropdownMenu.Root>
							<DropdownMenu.Trigger
								className="px-3 sm:px-4 py-3 bg-white rounded-lg flex items-center shadow-slight"
								aria-label="Navigation menu"
							>
								{/* Hamburger icon on mobile, text on desktop */}
								<div className="sm:hidden">
									<svg width="20" height="20" viewBox="0 0 20 20" fill="none">
										<path
											d="M3 5H17M3 10H17M3 15H17"
											stroke="#001726"
											strokeWidth="1.5"
											strokeLinecap="round"
										/>
									</svg>
								</div>
								<div className="hidden sm:block">
									{icons === "todo" && "TO-DO"}
									{icons === "titles" && "CERTIFICATIONS"}
									{icons === "account" && "ACCOUNT"}
								</div>
								<svg
									width="17"
									height="17"
									viewBox="0 0 17 17"
									fill="none"
									className="ml-0.5 hidden sm:block"
								>
									<path
										d="M11.3473 7.17174L8.00896 10.5L4.68065 7.16169"
										stroke="#001726"
										strokeWidth="1.33333"
										strokeLinecap="round"
										strokeLinejoin="round"
									/>
								</svg>
							</DropdownMenu.Trigger>
							<DropdownMenu.Portal>
								<DropdownMenu.Content
									className="rounded-xl z-50 p-1 bg-white shadow-slight flex flex-col gap-2 border border-[#EAEAEA] min-w-[160px]"
									align="end"
									side="bottom"
									sideOffset={5}
								>
									<DropdownMenu.Item className="group focus:bg-[#F1F1F1] hover:bg-[#F1F1F1] rounded-lg">
										<Link to="/todo" viewTransition>
											<div className="text-[#8C9296] group-focus:text-black group-hover:text-black p-2">
												TO-DO
											</div>
										</Link>
									</DropdownMenu.Item>
									<DropdownMenu.Item className="group focus:bg-[#F1F1F1] hover:bg-[#F1F1F1] rounded-lg">
										<Link to="/certifications" viewTransition>
											<div className="text-[#8C9296] group-focus:text-black group-hover:text-black p-2">
												CERTIFICATIONS
											</div>
										</Link>
									</DropdownMenu.Item>
									<DropdownMenu.Item className="group focus:bg-[#F1F1F1] hover:bg-[#F1F1F1] rounded-lg">
										<Link to="/account" viewTransition>
											<div className="text-[#8C9296] group-focus:text-black group-hover:text-black p-2">
												ACCOUNT
											</div>
										</Link>
									</DropdownMenu.Item>
								</DropdownMenu.Content>
							</DropdownMenu.Portal>
						</DropdownMenu.Root>
					)}
				</div>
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
