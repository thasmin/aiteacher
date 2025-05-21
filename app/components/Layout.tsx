import { Link } from "@tanstack/react-router";
import clsx from "clsx";

interface Props {
	title?: React.ReactNode;
	icons?: "title" | "titles" | "account" | "search";
	children: React.ReactNode;
}
const Layout = ({ title, icons = "title", children }: Props) => {
	return (
		<div>
			<header>
				{typeof title === "string" ? (
					<div className="p-4 mt-18 md:mt-0 text-2xl font-semibold tracking-tight text-center">
						{title}
					</div>
				) : (
					<div className="p-4 mt-18 md:mt-0 text-2xl">{title}</div>
				)}
				<div className="absolute top-0 left-0 right-0 flex justify-between p-4">
					<div className="flex gap-1 bg-white p-1 rounded-xl">
						{icons === "title" && (
							<Link
								to="/title/$slug"
								params={{ slug: "aws-certified-cloud-practitioner" }}
								viewTransition
								className="rounded-lg bg-[#F1F1F1] w-9 h-9 flex justify-center items-center"
							>
								<svg
									style={{ viewTransitionName: "layout-title-icon" }}
									className="w-6 h-6 fill-none stroke-black"
									viewBox="0 0 24 24"
								>
									<title>title icon</title>
									<path
										d="M10.2998 21.6H5.49978C4.1743 21.6 3.09978 20.5254 3.09979 19.2L3.09989 4.80001C3.09989 3.47453 4.17441 2.40002 5.49989 2.40002H16.3002C17.6256 2.40002 18.7002 3.47454 18.7002 4.80002V11.4M13.9002 18.2L16.1002 20.4L20.9002 15.5998M7.30017 7.20002H14.5002M7.30017 10.8H14.5002M7.30017 14.4H10.9002"
										strokeWidth="2"
										strokeLinecap="round"
									/>
								</svg>
							</Link>
						)}
						<Link
							to="/titles"
							viewTransition
							className={clsx(
								"rounded-lg w-9 h-9 flex justify-center items-center",
								icons === "titles" && "bg-[#F1F1F1]",
							)}
						>
							<svg
								style={{ viewTransitionName: "layout-titles-icon" }}
								className={clsx(
									"w-6 h-6 fill-none",
									icons === "title" ? "stroke-[#8c9296]" : "stroke-black",
								)}
								viewBox="0 0 24 24"
							>
								<title>titles icon</title>
								<path
									d="M11.5202 6.23999V9.12C11.5202 9.65019 11.95 10.08 12.4802 10.08H15.3602M17.2802 2.39999H10.56C9.49958 2.39999 8.63997 3.2596 8.63996 4.31998V6.23999M17.2802 2.39999H17.8157C18.0861 2.39999 18.3434 2.51386 18.5297 2.70982C18.8096 3.0043 19.2529 3.45771 19.6802 3.83999C20.015 4.13961 20.5411 4.67731 20.8562 5.0041C21.0265 5.18082 21.1202 5.41679 21.1202 5.66226L21.1202 6.23999M17.2802 2.39999V5.27999C17.2802 5.81019 17.71 6.23999 18.2402 6.23999H21.1202M21.1202 6.23999L21.1199 15.84C21.1199 16.9004 20.2603 17.76 19.1999 17.76H15.3599M13.9202 7.67999C13.4929 7.29771 13.0496 6.8443 12.7697 6.54982C12.5834 6.35386 12.3261 6.23999 12.0557 6.23999H4.79996C3.73958 6.23999 2.87996 7.0996 2.87996 8.15998L2.87988 19.6799C2.87988 20.7403 3.73949 21.6 4.79988 21.6L13.4399 21.6C14.5003 21.6 15.3599 20.7404 15.3599 19.68L15.3602 9.50226C15.3602 9.25679 15.2665 9.02082 15.0962 8.8441C14.7811 8.51731 14.255 7.97961 13.9202 7.67999Z"
									strokeWidth="2"
									strokeLinecap="round"
								/>
							</svg>
						</Link>
						<Link
							to="/account"
							className={clsx(
								"rounded-lg w-9 h-9 flex justify-center items-center",
								icons === "account" && "bg-[#F1F1F1]",
							)}
						>
							<svg
								style={{ viewTransitionName: "layout-account-icon" }}
								className="w-6 h-6 fill-none stroke-[#8C9296]"
								viewBox="0 0 24 24"
							>
								<title>account icon</title>
								<path
									d="M20.3995 21.6L20.3998 18.0003C20.4 16.012 18.7882 14.4 16.7998 14.4H7.20056C5.2125 14.4 3.60079 16.0115 3.60056 17.9996L3.60016 21.6M15.6002 5.99999C15.6002 7.98822 13.9884 9.59999 12.0002 9.59999C10.0119 9.59999 8.40016 7.98822 8.40016 5.99999C8.40016 4.01177 10.0119 2.39999 12.0002 2.39999C13.9884 2.39999 15.6002 4.01177 15.6002 5.99999Z"
									strokeWidth="2"
									strokeLinecap="round"
								/>
							</svg>
						</Link>
					</div>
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
								<title>search icon</title>
								<path
									d="M16.9268 17.04L20.4 20.4M19.28 11.44C19.28 15.7699 15.7699 19.28 11.44 19.28C7.11006 19.28 3.59998 15.7699 3.59998 11.44C3.59998 7.11009 7.11006 3.60001 11.44 3.60001C15.7699 3.60001 19.28 7.11009 19.28 11.44Z"
									strokeWidth="2"
									strokeLinecap="round"
								/>
							</svg>
						</div>
					</div>
				</div>
			</header>
			<main className="relative p-2 md:p-4 flex-1 max-w-full md:max-w-6xl mx-auto">
				{children}
			</main>
		</div>
	);
};

export default Layout;
