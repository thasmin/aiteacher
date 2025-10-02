import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { authClient } from "../lib/authClient";
import { useTRPC } from "../trpc/react";

const PageFooter = () => {
	const trpc = useTRPC();
	const session = useQuery({
		queryKey: trpc.session.getSession.queryKey(),
		queryFn: () => authClient.getSession().then((s) => s.data),
	});

	return (
		<footer className="border-t border-[#EAEAEA] mt-10">
			<div className="py-8 text-sm text-center text-[#6E7376] flex flex-col md:flex-row justify-between items-center gap-4 md:gap-0 max-w-6xl mx-auto px-2">
				<div className="flex items-center gap-1">
					© 2025
					<div className="font-geist text-xl tracking-tight">
						<b>Knowledge Gap</b> Guide
					</div>
				</div>
				<div className="flex flex-col items-center md:items-end gap-3">
					<div className="flex gap-10 mb-2 font-semibold">
						{session.data ? (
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
								className="rounded-3xl bg-[#222222] text-white px-4 py-2"
							>
								Login
							</Link>
						)}
					</div>
					<div className="flex gap-5 text-xs">
						<Link to="/tos">Terms of Service</Link>
						<Link to="/privacy">Privacy Policy</Link>
					</div>
				</div>
			</div>
		</footer>
	);
};

export default PageFooter;
