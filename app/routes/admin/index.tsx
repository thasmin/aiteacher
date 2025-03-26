import { Link, createFileRoute, redirect } from "@tanstack/react-router";
import Layout from "../../components/Layout";

export const Route = createFileRoute("/admin/")({
	beforeLoad: (ctx) => {
		const user = ctx.context.user;
		if (!user) throw redirect({ to: "/login" });
		if (user.role !== "admin") throw redirect({ to: "/" });
	},
	component: AdminPage,
});

function AdminPage() {
	return (
		<Layout>
			<div className="max-w-4xl mx-auto flex flex-wrap gap-4">
				<Link
					to="/admin/resources"
					className="border rounded p-1 w-40 h-40 flex items-center justify-center"
				>
					Resources
				</Link>
				<Link
					to="/admin/los"
					className="border rounded p-1 w-40 h-40 flex items-center justify-center"
				>
					Learning Objectives
				</Link>
				<Link
					to="/admin/users"
					className="border rounded p-1 w-40 h-40 flex items-center justify-center"
				>
					Users
				</Link>
			</div>
		</Layout>
	);
}
