import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { authClient } from "../lib/authClient";
import { useTRPC } from "../trpc/react";

const PageHeader = () => {
	const trpc = useTRPC();
	const session = useQuery({
		queryKey: trpc.session.getSession.queryKey(),
		queryFn: () => authClient.getSession().then((s) => s.data),
	});

	return (
		<header className="max-w-6xl mx-auto flex flex-col md:flex-row gap-2 justify-between items-center py-4 md:py-8">
			<div className="font-geist text-2xl tracking-tight">
				<b>Knowledge Gap</b> Guide
			</div>
			<div className="flex gap-5 md:gap-10 items-center">
				{session.isLoading && <div className="py-2">&nbsp;</div>}
				{!session.isLoading &&
					(session.data ? (
						<Link
							to="/todo"
							viewTransition
							className="rounded-3xl bg-[#222222] text-white px-4 py-2"
						>
							Continue Learning
						</Link>
					) : (
						<Link
							to="/login"
							viewTransition
							className="text-sm md:text-base py-2"
						>
							Login
						</Link>
					))}
			</div>
		</header>
	);
};

export default PageHeader;
