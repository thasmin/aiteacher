import { Link } from "@tanstack/react-router";
import { Route } from "../routes/__root";
import NavMenu from "./NavMenu";

const PageHeader = () => {
	const { session } = Route.useRouteContext();

	return (
		<header className="max-w-6xl mx-auto flex flex-row gap-2 justify-between items-center py-4 md:py-8 px-4 sm:px-0">
			<div className="font-geist text-2xl tracking-tight">
				<b>Knowledge Gap</b> Guide
			</div>
			<div className="flex gap-5 md:gap-10 items-center">
				{!session && (
					<Link
						to="/login"
						viewTransition
						className="text-sm md:text-base py-2"
					>
						Login
					</Link>
				)}
				{session && <NavMenu />}
			</div>
		</header>
	);
};

export default PageHeader;
