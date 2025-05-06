import { Link, createFileRoute } from "@tanstack/react-router";
import Layout from "../components/Layout";

export const Route = createFileRoute("/")({
	component: Home,
	loader: async ({ context: { session } }) => {
		return { session };
	},
});

function Home() {
	const { session } = Route.useLoaderData();

	return (
		<Layout>
			This is the home page.
			<Link to="/titles" className="border rounded p-1">
				Go to titles
			</Link>
		</Layout>
	);
}
