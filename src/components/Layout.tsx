import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Link } from "@tanstack/react-router";
import clsx from "clsx";
import { stripedBorderStyle } from "../lib/clientUtils";
import FeedbackButton from "./FeedbackButton";
import PageFooter from "./PageFooter";
import PageHeader from "./PageHeader";

const TodoMenuItem = ({ className }: { className?: string }) => (
	<div className={clsx("flex gap-2 items-center px-2 py-1", className)}>
		<svg className="fill-none w-4 h-4 shrink-0" viewBox="0 0 16 16">
			<path
				d="M6.86665 14.4001H3.66664C2.78299 14.4001 2.06664 13.6837 2.06665 12.8001L2.06671 3.20009C2.06672 2.31644 2.78306 1.6001 3.66671 1.6001H10.8669C11.7505 1.6001 12.4669 2.31644 12.4669 3.2001V7.6001M9.2669 12.1334L10.7336 13.6001L13.9336 10.4M4.8669 4.8001H9.6669M4.8669 7.2001H9.6669M4.8669 9.6001H7.2669"
				stroke="currentColor"
				strokeWidth="1.33333"
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
		</svg>
		<div className="text-xl font-light">To-do</div>
	</div>
);

const CertificationsMenuItem = ({ className }: { className?: string }) => (
	<div className={clsx("flex gap-2 items-center px-2 py-1", className)}>
		<svg className="fill-none w-4 h-4 shrink-0" viewBox="0 0 16 16">
			<path
				d="M7.68012 4.15985V6.07985C7.68012 6.43332 7.96666 6.71985 8.32012 6.71985H10.2401M11.5201 1.59985H7.03997C6.33305 1.59985 5.75998 2.17293 5.75997 2.87985V4.15985M11.5201 1.59985H11.8772C12.0574 1.59985 12.2289 1.67577 12.3531 1.8064C12.5397 2.00272 12.8353 2.305 13.1201 2.55985C13.3434 2.7596 13.6941 3.11807 13.9041 3.33592C14.0177 3.45374 14.0801 3.61105 14.0801 3.7747L14.0801 4.15985M11.5201 1.59985V3.51985C11.5201 3.87332 11.8067 4.15985 12.1601 4.15985H14.0801M14.0801 4.15985L14.0799 10.5599C14.0799 11.2668 13.5069 11.8399 12.7999 11.8399H10.2399M9.28012 5.11985C8.99528 4.865 8.69971 4.56272 8.51311 4.3664C8.38894 4.23577 8.21738 4.15985 8.03715 4.15985H3.19997C2.49305 4.15985 1.91998 4.73293 1.91997 5.43985L1.91992 13.1198C1.91992 13.8267 2.49299 14.3998 3.19992 14.3998L8.95994 14.3999C9.66686 14.3999 10.2399 13.8268 10.2399 13.1199L10.2401 6.3347C10.2401 6.17105 10.1777 6.01374 10.0641 5.89593C9.85409 5.67807 9.50336 5.3196 9.28012 5.11985Z"
				stroke="currentColor"
				strokeWidth="1.33333"
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
		</svg>
		<div className="text-xl font-light">Certifications</div>
	</div>
);

const AccountMenuItem = ({ className }: { className?: string }) => (
	<div className={clsx("flex gap-2 items-center px-2 py-1", className)}>
		<svg className="fill-none w-4 h-4 shrink-0" viewBox="0 0 16 16">
			<path
				d="M13.5997 14.4L13.5999 12.0002C13.6001 10.6746 12.5255 9.59997 11.1999 9.59997H4.80042C3.47504 9.59997 2.40057 10.6743 2.40042 11.9997L2.40015 14.4M10.4001 3.99998C10.4001 5.32546 9.32563 6.39997 8.00015 6.39997C6.67466 6.39997 5.60015 5.32546 5.60015 3.99998C5.60015 2.67449 6.67466 1.59998 8.00015 1.59998C9.32563 1.59998 10.4001 2.67449 10.4001 3.99998Z"
				stroke="currentColor"
				strokeWidth="1.33333"
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
		</svg>
		<div className="text-xl font-light">Account</div>
	</div>
);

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
			<div className="relative max-w-6xl mx-auto min-h-12 flex items-center justify-center text-[#001726]">
				{typeof title === "string" ? (
					<div className="text-2xl font-semibold tracking-tight text-center">
						{title}
					</div>
				) : (
					<div className="text-2xl">{title}</div>
				)}
				<div className="absolute top-0 left-0">
					{backTo && (
						<Link
							to={backTo as string}
							viewTransition
							className="rounded-xl bg-[#FDFDFD] p-2 flex items-center justify-center"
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
							<DropdownMenu.Trigger className="px-4 py-3 bg-white rounded-lg flex items-center shadow-slight">
								{icons === "todo" && <div>TO-DO</div>}
								{icons === "titles" && <div>CERTIFICATIONS</div>}
								{icons === "account" && <div>ACCOUNT</div>}
								<svg
									width="17"
									height="17"
									viewBox="0 0 17 17"
									fill="none"
									className="ml-0.5"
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
									className="rounded-xl p-1 shadow-xl z-50"
									style={stripedBorderStyle("gray-dark")}
									align="start"
									side="bottom"
									sideOffset={5}
								>
									<div className="p-1 bg-white">
										<DropdownMenu.Item className="group focus:bg-[#F1F1F1] hover:bg-[#F1F1F1] rounded-lg">
											<Link to="/todo" viewTransition>
												<TodoMenuItem className="text-[#8C9296] group-focus:text-black group-hover:text-black" />
											</Link>
										</DropdownMenu.Item>
										<DropdownMenu.Item className="group focus:bg-[#F1F1F1] hover:bg-[#F1F1F1] rounded-lg">
											<Link to="/certifications" viewTransition>
												<CertificationsMenuItem className="text-[#8C9296] group-focus:text-black group-hover:text-black" />
											</Link>
										</DropdownMenu.Item>
										<DropdownMenu.Item className="group focus:bg-[#F1F1F1] hover:bg-[#F1F1F1] rounded-lg">
											<Link to="/account" viewTransition>
												<AccountMenuItem className="text-[#8C9296] group-focus:text-black group-hover:text-black" />
											</Link>
										</DropdownMenu.Item>
									</div>
								</DropdownMenu.Content>
							</DropdownMenu.Portal>
						</DropdownMenu.Root>
					)}

					{/*
					<div className="flex gap-1 bg-white p-1 rounded-xl">
						<div
							className={clsx(
								"rounded-lg w-9 h-9 flex justify-center items-center",
								icons === "search" && "bg-[#F1F1F1]",
							)}
						>
							<svg
								className="w-6 h-6 fill-none stroke-[#8C9296]"
								viewBox="0 0 24 24"
							>
								<path
									d="M16.9268 17.04L20.4 20.4M19.28 11.44C19.28 15.7699 15.7699 19.28 11.44 19.28C7.11006 19.28 3.59998 15.7699 3.59998 11.44C3.59998 7.11009 7.11006 3.60001 11.44 3.60001C15.7699 3.60001 19.28 7.11009 19.28 11.44Z"
									strokeWidth="2"
									strokeLinecap="round"
								/>
							</svg>
						</div>
					</div>
					*/}
				</div>
			</div>
			<main className="relative p-2 md:p-4 flex-1 max-w-full md:max-w-4xl mx-auto">
				{children}
			</main>
			{!hideFeedback && <FeedbackButton />}
			<PageFooter />
		</div>
	);
};

export default Layout;
