import { createFileRoute, redirect } from "@tanstack/react-router";
import Layout from "../components/Layout";
import { sendMagicLink } from "../lib/serverFns";
import { getFacebookLoginUrl } from "../lib/auth/facebook";
import { getGoogleLoginUrl } from "../lib/auth/google";

export const Route = createFileRoute("/login")({
	component: RouteComponent,
	loader: async ({ context: { session } }) => {
		if (session) throw redirect({ href: "/" });
	},
});

function RouteComponent() {
	const handleFacebookLogin = async () => {
		const url = await getFacebookLoginUrl();
		if (url) window.location.href = url;
	};

	const handleGoogleLogin = async () => {
		const url = await getGoogleLoginUrl();
		if (url) window.location.href = url;
	};

	return (
		<Layout>
			<div className="mt-2">
				<button
					type="button"
					className="border rounded p-1"
					onClick={handleFacebookLogin}
				>
					Login with Facebook
				</button>
			</div>

			<div className="mt-2">
				<button
					type="button"
					className="border rounded p-1"
					onClick={handleGoogleLogin}
				>
					Login with Google
				</button>
			</div>

			<form
				action={sendMagicLink.url}
				method="post"
				className="mt-2"
				onSubmit={async (e) => {
					e.preventDefault();
					const formData = new FormData(e.currentTarget);
					const email = formData.get("email")?.toString();
					if (!email) return;
					const response = await sendMagicLink({ data: { email } });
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
