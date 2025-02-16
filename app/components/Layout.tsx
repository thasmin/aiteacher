import { Link } from "@tanstack/react-router";

interface Props {
	children: React.ReactNode;
	user: { name: string } | null;
}
const Layout = ({ children, user }: Props) => {
	return (
		<div className="flex flex-col min-h-screen">
			<header className="flex items-center justify-between p-4">
				<Link to="/">
					<h1 className="text-3xl font-bold">AI Teacher</h1>
				</Link>
				<nav className="flex items-center gap-4">
					<a href="/" className="border rounded p-1">
						Home
					</a>
					{user ? (
						<div>Logged in as {user.name}</div>
					) : (
						<Link to="/login" className="border rounded p-1">
							Login
						</Link>
					)}
				</nav>
			</header>
			<main className="p-4">{children}</main>
			<footer className="p-4">
				<p>Copyright © 2025 Axelby</p>
			</footer>
		</div>
	);
};

export default Layout;
