import { Link } from "@tanstack/react-router";
import { useSessionQuery } from "../lib/authClient";

interface Props {
	title?: React.ReactNode;
	children: React.ReactNode;
}
const Layout = ({ title, children }: Props) => {
	const session = useSessionQuery();
	return (
		<div className="flex flex-col min-h-screen bg-[#D9D9D9]">
			<header className="flex items-center justify-between p-4">
				<div className="flex gap-1 bg-white p-1 rounded-xl">
					<Link
						to="/title/$titleId"
						params={{ titleId: 1 }}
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
				{title}
				<div className="flex gap-1 bg-white p-1 rounded-xl">
					<div className="rounded-lg bg-[#F1F1F1] w-9 h-9 flex justify-center items-center">
						<div className="rounded-full w-2 h-2 bg-[#8B9296]" />
					</div>
				</div>
			</header>
			<main className="p-4 flex-1 max-w-6xl mx-auto">{children}</main>
			<footer className="p-4">
				<p>Copyright © 2025 Axelby</p>
			</footer>
		</div>
	);
};

export default Layout;
