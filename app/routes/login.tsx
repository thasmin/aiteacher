import { createFileRoute } from "@tanstack/react-router";
import Layout from "../components/Layout";
import { sendMagicLink } from "../lib/serverFns";
import { getFacebookLoginUrl } from "../lib/auth/facebook";
import { getGoogleLoginUrl } from "../lib/auth/google";
import { setCookie } from "@tanstack/start/server";

export const Route = createFileRoute("/login")({
	component: RouteComponent,
	loader: async () => {
		const [fbLoginUrl, google] = await Promise.all([
			getFacebookLoginUrl(),
			getGoogleLoginUrl(),
		]);
		if (google)
			setCookie("aitGoogleCodeVerifier", google.codeVerifier, {
				path: "/",
				httpOnly: true,
				secure: process.env.NODE_ENV === "production",
				sameSite: "lax",
				expires: new Date(Date.now() + 1000 * 60 * 60 * 24 * 7),
			});
		return {
			fbLoginUrl,
			googleLoginUrl: google?.url,
		};
	},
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

			{state.googleLoginUrl && (
				<div className="mt-2">
					<a href={state.googleLoginUrl} className="border rounded p-1">
						Login with Google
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
