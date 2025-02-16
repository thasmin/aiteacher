import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/start";
import Layout from "../components/Layout";
import { getFacebookLoginUrl } from "../lib/oauth";
import { sendMagicLink } from "../lib/serverFns";

const getFBLoginUrl = createServerFn({
	method: "GET",
}).handler(async () => (await getFacebookLoginUrl())?.toString());

export const Route = createFileRoute("/login")({
	component: RouteComponent,
	loader: async () => ({
		fbLoginUrl: await getFBLoginUrl(),
	}),
});

function RouteComponent() {
	const state = Route.useLoaderData();

	return (
		<Layout user={null}>
			{state.fbLoginUrl && (
				<div className="mt-2">
					<a href={state.fbLoginUrl} className="border rounded p-1">
						Login with Facebook
					</a>
				</div>
			)}

			<form
				action={sendMagicLink.url}
				method="post"
				className="mt-2"
				onSubmit={async (e) => {
					e.preventDefault();
					const formData = new FormData(e.currentTarget);
					const response = await sendMagicLink({ data: formData });
					console.log(response);
				}}
			>
				<label htmlFor="email">Email</label>
				<input
					id="email"
					type="text"
					name="email"
					className="border rounded p-1"
				/>
				<button type="submit" className="border rounded p-1">
					Login with Email
				</button>
			</form>
		</Layout>
	);
}
