import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { authClient } from "../lib/authClient";
import { useTRPC } from "../trpc/react";
import NavMenu from "./NavMenu";

const PageHeader = () => {
	const trpc = useTRPC();
	const session = useQuery({
		queryKey: trpc.session.getSession.queryKey(),
		queryFn: () => authClient.getSession().then((s) => s.data),
	});

	return (
		<header className="max-w-6xl mx-auto flex flex-row gap-2 justify-between items-center py-4 md:py-8 px-4 sm:px-0">
			<div className="font-geist text-2xl tracking-tight">
				<b>Knowledge Gap</b> Guide
			</div>
			<div className="flex gap-5 md:gap-10 items-center">
				{session.isLoading && <div className="py-2">&nbsp;</div>}
				{!session.isLoading && !session.data && (
					<Link
						to="/login"
						viewTransition
						className="text-sm md:text-base py-2"
					>
						Login
					</Link>
				)}
				{!session.isLoading && session.data && <NavMenu />}
			</div>
		</header>
	);
};

export default PageHeader;
