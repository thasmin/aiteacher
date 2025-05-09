import { Link } from "@tanstack/react-router";

interface Props {
	title?: React.ReactNode;
	children: React.ReactNode;
}
const Layout = ({ title, children }: Props) => {
	return (
		<div className="flex flex-col min-h-screen">
			<header className="relative">
				<div className="p-4 mt-18 md:mt-0 text-2xl font-semibold tracking-tight text-center">
					{title}
				</div>
				<div className="absolute top-0 left-0 right-0 flex justify-between p-4">
					<div className="flex gap-1 bg-white p-1 rounded-xl">
						<Link
							to="/title/$slug"
							params={{ slug: "aws-certified-cloud-practitioner" }}
							viewTransition
							className="rounded-lg bg-[#F1F1F1] w-9 h-9 flex justify-center items-center"
						>
							<div className="rounded-full w-2 h-2 bg-[#8B9296]" />
						</Link>
						<Link
							to="/titles"
							viewTransition
							className="rounded-lg bg-[#F1F1F1] w-9 h-9 flex justify-center items-center"
						>
							<div className="rounded-full w-2 h-2 bg-[#8B9296]" />
						</Link>
						<Link
							to="/account"
							className="rounded-lg bg-[#F1F1F1] w-9 h-9 flex justify-center items-center"
						>
							<div className="rounded-full w-2 h-2 bg-[#8B9296]" />
						</Link>
					</div>
					<div className="flex gap-1 bg-white p-1 rounded-xl">
						<div className="rounded-lg bg-[#F1F1F1] w-9 h-9 flex justify-center items-center">
							<div className="rounded-full w-2 h-2 bg-[#8B9296]" />
						</div>
					</div>
				</div>
			</header>
			<main className="p-2 md:p-4 flex-1 max-w-6xl mx-auto">{children}</main>
			<footer className="p-2 md:p-4">
				<p>Copyright © 2025 Axelby</p>
			</footer>
		</div>
	);
};

export default Layout;
