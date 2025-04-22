import { createFileRoute, redirect } from "@tanstack/react-router";
import { useState } from "react";
import Layout from "../components/Layout";
import { authClient, useSessionQuery } from "../lib/authClient";

export const Route = createFileRoute("/login")({
	component: RouteComponent,
	beforeLoad: () => {},
	loader: async ({ context: { session } }) => {
		if (session) throw redirect({ href: "/" });
	},
});

function RouteComponent() {
	const sessionQuery = useSessionQuery();

	const [email, setEmail] = useState("");

	return (
		<Layout>
			<div className="mt-2">
				<button
					type="button"
					className="border rounded p-1"
					onClick={() => authClient.signIn.social({ provider: "facebook" })}
				>
					Login with Facebook
				</button>
			</div>

			<div className="mt-2">
				<button
					type="button"
					className="border rounded p-1"
					onClick={() => authClient.signIn.social({ provider: "google" })}
				>
					Login with Google
				</button>
			</div>

			<label htmlFor="email">Email</label>
			<input
				id="email"
				type="text"
				name="email"
				className="border rounded p-1"
				value={email}
				onChange={(e) => setEmail(e.target.value)}
				onKeyDown={(e) => {
					if (e.key === "Enter")
						authClient.signIn.magicLink({ email, callbackURL: "/" });
				}}
			/>
			<button
				type="button"
				className="mt-2 border rounded p-1"
				onClick={() => authClient.signIn.magicLink({ email, callbackURL: "/" })}
			>
				Login with Email
			</button>

			<pre>{JSON.stringify(sessionQuery.data, null, 2)}</pre>
		</Layout>
	);
}
