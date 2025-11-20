import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Link } from "@tanstack/react-router";

const NavMenu = () => {
	return (
		<>
			{/* Desktop: show links directly */}
			<nav className="hidden md:flex gap-6 items-center">
				<Link
					to="/todo"
					viewTransition
					className="text-sm text-[#001726] hover:text-black"
				>
					TO-DO
				</Link>
				<Link
					to="/certifications"
					viewTransition
					className="text-sm text-[#001726] hover:text-black"
				>
					CERTIFICATIONS
				</Link>
				<Link
					to="/account"
					viewTransition
					className="text-sm text-[#001726] hover:text-black"
				>
					ACCOUNT
				</Link>
			</nav>
			{/* Mobile: hamburger dropdown */}
			<div className="md:hidden">
				<DropdownMenu.Root>
					<DropdownMenu.Trigger
						className="p-2 bg-white rounded-lg flex items-center shadow-md border border-gray-200"
						aria-label="Navigation menu"
					>
						<svg width="20" height="20" viewBox="0 0 20 20" fill="none">
							<path
								d="M3 5H17M3 10H17M3 15H17"
								stroke="black"
								strokeWidth="2"
								strokeLinecap="round"
							/>
						</svg>
					</DropdownMenu.Trigger>
					<DropdownMenu.Portal>
						<DropdownMenu.Content
							className="rounded-xl z-50 p-1 bg-white shadow-lg flex flex-col gap-2 border border-gray-300 min-w-[160px]"
							align="end"
							side="bottom"
							sideOffset={5}
						>
							<DropdownMenu.Item asChild>
								<Link
									to="/todo"
									viewTransition
									className="text-gray-700 focus:text-black focus:bg-[#F1F1F1] hover:text-black hover:bg-[#F1F1F1] p-2 block rounded-lg"
								>
									TO-DO
								</Link>
							</DropdownMenu.Item>
							<DropdownMenu.Item asChild>
								<Link
									to="/certifications"
									viewTransition
									className="text-gray-700 focus:text-black focus:bg-[#F1F1F1] hover:text-black hover:bg-[#F1F1F1] p-2 block rounded-lg"
								>
									CERTIFICATIONS
								</Link>
							</DropdownMenu.Item>
							<DropdownMenu.Item asChild>
								<Link
									to="/account"
									viewTransition
									className="text-gray-700 focus:text-black focus:bg-[#F1F1F1] hover:text-black hover:bg-[#F1F1F1] p-2 block rounded-lg"
								>
									ACCOUNT
								</Link>
							</DropdownMenu.Item>
						</DropdownMenu.Content>
					</DropdownMenu.Portal>
				</DropdownMenu.Root>
			</div>
		</>
	);
};

export default NavMenu;
