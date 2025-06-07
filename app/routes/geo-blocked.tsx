import { createFileRoute } from "@tanstack/react-router";
import Layout from "../components/Layout";

export const Route = createFileRoute("/geo-blocked")({
	component: RouteComponent,
});

function RouteComponent() {
	return (
		<Layout title="AI Teacher">
			<div className="text-center">
				<h1 className="text-4xl font-bold mb-4">Access Denied</h1>
				<p className="text-lg">
					AI Teacher is currently only available to students in the US and
					Canada.
				</p>
				<p className="text-sm text-gray-500 mt-2">
					If you believe this is a mistake, please contact support.
				</p>
			</div>
		</Layout>
	);
}
