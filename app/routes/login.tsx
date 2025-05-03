import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import Layout from "../components/Layout";
import { authClient } from "../lib/authClient";

export const Route = createFileRoute("/login")({
	component: RouteComponent,
	loader: async ({ context: { session } }) => {
		if (session) throw redirect({ href: "/" });
	},
});

function RouteComponent() {
	const router = useRouter();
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

			<div className="mt-2">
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
					onClick={() =>
						authClient.signIn.magicLink({ email, callbackURL: "/" })
					}
				>
					Login with Email
				</button>
			</div>

			<div className="mt-2">
				<button
					type="button"
					className="border rounded p-1"
					onClick={() =>
						authClient.signIn
							.anonymous()
							.then(() => router.navigate({ to: "/" }))
					}
				>
					Log in as Guest
				</button>
			</div>
		</Layout>
	);
}
