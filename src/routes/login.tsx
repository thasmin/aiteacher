import { useQueryClient } from "@tanstack/react-query";
import {
	createFileRoute,
	Link,
	redirect,
	useRouter,
} from "@tanstack/react-router";
import { useState } from "react";
import * as z from "zod/v4";
import Layout from "../components/Layout";
import { useToast } from "../components/ToastContext";
import { authClient } from "../lib/authClient";
import useMagicLinkRateLimiter from "../lib/hooks/useMagicLinkRateLimiter";
import { useTRPC } from "../trpc/react";

const ENABLE_ANONYMOUS_LOGIN =
	import.meta.env.VITE_ENABLE_ANONYMOUS_LOGIN === "true";

export const Route = createFileRoute("/login")({
	component: RouteComponent,
	validateSearch: z.object({ back: z.string().optional() }),
	loader: async ({ context: { session } }) => {
		if (session && !session.isAnonymous) throw redirect({ href: "/todo" });
		return { session };
	},
});

const FacebookIcon = () => (
	<svg className="w-5 h-5 mr-2" viewBox="0 0 24 24" fill="#1877F2">
		<title>Facebook logo</title>
		<path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
	</svg>
);

const GoogleIcon = () => (
	<svg className="w-5 h-5 mr-2" viewBox="0 0 24 24">
		<title>Google logo</title>
		<path
			d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
			fill="#4285F4"
		/>
		<path
			d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
			fill="#34A853"
		/>
		<path
			d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
			fill="#FBBC05"
		/>
		<path
			d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
			fill="#EA4335"
		/>
	</svg>
);

const EmailIcon = () => (
	<svg className="w-5 h-5 mr-2" fill="currentColor" viewBox="0 0 20 20">
		<title>Email icon</title>
		<path d="M2.003 5.884L10 9.882l7.997-3.998A2 2 0 0016 4H4a2 2 0 00-1.997 1.884z" />
		<path d="M18 8.118l-8 4-8-4V14a2 2 0 002 2h12a2 2 0 002-2V8.118z" />
	</svg>
);

const GuestIcon = () => (
	<svg className="w-5 h-5 mr-2" fill="currentColor" viewBox="0 0 20 20">
		<title>Guest user icon</title>
		<path
			fillRule="evenodd"
			d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-6-3a2 2 0 11-4 0 2 2 0 014 0zm-2 4a5 5 0 00-4.546 2.916A5.986 5.986 0 0010 16a5.986 5.986 0 004.546-2.084A5 5 0 0010 11z"
			clipRule="evenodd"
		/>
	</svg>
);

function RouteComponent() {
	const router = useRouter();
	const toast = useToast();
	const queryClient = useQueryClient();
	const trpc = useTRPC();
	const { session } = Route.useLoaderData();

	const [email, setEmail] = useState("");
	const [otp, setOtp] = useState("");
	const [isLoadingMagicLink, setIsLoadingMagicLink] = useState(false);
	const [isLoadingOtp, setIsLoadingOtp] = useState(false);
	const [isVerifyingOtp, setIsVerifyingOtp] = useState(false);
	const [showOtpInput, setShowOtpInput] = useState(false);
	const { back: backToUrl } = Route.useSearch();
	const callbackURL = backToUrl ?? "/todo";

	const { cooldownRemaining, isCoolingDown, sendMagicLink } =
		useMagicLinkRateLimiter();

	const handleMagicLink = async () => {
		if (!email) {
			toast.show("Please enter your email address.", {
				type: "error",
			});
			return;
		}
		setIsLoadingMagicLink(true);
		const result = await sendMagicLink(email, callbackURL);
		toast.show(result.message, {
			type: result.success ? "success" : "error",
		});
		setIsLoadingMagicLink(false);
	};

	const handleSendOTP = async () => {
		if (!email) {
			toast.show("Please enter your email address.", {
				type: "error",
			});
			return;
		}
		setIsLoadingOtp(true);
		const result = await authClient.emailOtp.sendVerificationOtp({
			email,
			type: "sign-in",
		});
		if (result.error) {
			toast.show(result.error.message || "Failed to send code", {
				type: "error",
			});
		} else {
			setShowOtpInput(true);
			toast.show("Code sent to your email!", {
				type: "success",
			});
		}
		setIsLoadingOtp(false);
	};

	const handleVerifyOTP = async () => {
		if (!email || !otp) {
			toast.show("Please enter both email and code.", {
				type: "error",
			});
			return;
		}
		setIsVerifyingOtp(true);
		const result = await authClient.signIn.emailOtp({
			email,
			otp,
		});
		if (result.error) {
			toast.show(result.error.message || "Invalid code", {
				type: "error",
			});
		} else {
			toast.show("Successfully signed in!", {
				type: "success",
			});
			// Invalidate session query to refresh PageHeader
			await queryClient.invalidateQueries({
				queryKey: trpc.session.getSession.queryKey(),
			});
			router.navigate({ to: callbackURL });
		}
		setIsVerifyingOtp(false);
	};

	return (
		<Layout title="Sign In">
			<div className="flex justify-center items-center min-h-[60vh]">
				<div className="bg-white p-8 rounded-lg shadow-lg w-full max-w-md">
					<h2 className="text-2xl font-bold mb-6 text-center">Welcome Back</h2>
					<p className="text-gray-600 mb-8 text-center">
						Sign in to create your account
					</p>

					<div className="space-y-4">
						<div className="flex flex-col space-y-3">
							<button
								type="button"
								className="flex items-center justify-center w-full py-2.5 px-4 rounded-lg bg-[#1877F2] text-white font-medium transition-colors hover:bg-[#1859F2] focus:outline-none focus:ring-2 focus:ring-[#1877F2] focus:ring-opacity-50"
								onClick={() =>
									authClient.signIn.social({
										provider: "facebook",
										callbackURL,
									})
								}
							>
								<FacebookIcon />
								Continue with Facebook
							</button>

							<button
								type="button"
								className="flex items-center justify-center w-full py-2.5 px-4 rounded-lg bg-white border border-gray-300 text-gray-700 font-medium transition-colors hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-gray-300 focus:ring-opacity-50"
								onClick={() =>
									authClient.signIn.social({ provider: "google", callbackURL })
								}
							>
								<GoogleIcon />
								Continue with Google
							</button>
						</div>

						<div className="relative my-6">
							<div className="absolute inset-0 flex items-center">
								<div className="w-full border-t border-gray-300" />
							</div>
							<div className="relative flex justify-center text-sm">
								<span className="px-2 bg-white text-gray-500">Or</span>
							</div>
						</div>

						<div className="space-y-4">
							<div>
								<label
									htmlFor="email"
									className="block text-sm font-medium text-gray-700 mb-1"
								>
									Email Address
								</label>
								<div className="relative">
									<div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400">
										<EmailIcon />
									</div>
									<input
										id="email"
										type="email"
										name="email"
										className="block w-full pl-10 pr-3 py-2.5 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
										placeholder="you@example.com"
										value={email}
										onChange={(e) => setEmail(e.target.value)}
										onKeyDown={(e) => {
											if (
												e.key === "Enter" &&
												!isLoadingMagicLink &&
												!isLoadingOtp &&
												!isCoolingDown
											)
												handleMagicLink();
										}}
									/>
								</div>
							</div>
							{!showOtpInput ? (
								<>
									<div className="flex space-x-2">
										<button
											type="button"
											className={`flex items-center justify-center flex-1 py-2.5 px-4 rounded-lg ${
												isLoadingMagicLink || isCoolingDown
													? "bg-blue-400 cursor-not-allowed opacity-60"
													: "bg-blue-600 hover:bg-blue-700"
											} text-white font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-opacity-50`}
											onClick={handleMagicLink}
											disabled={isLoadingMagicLink || isCoolingDown}
										>
											<EmailIcon />
											Magic Link
										</button>

										<button
											type="button"
											className={`flex items-center justify-center flex-1 py-2.5 px-4 rounded-lg ${
												isLoadingOtp || isCoolingDown
													? "bg-green-400 cursor-not-allowed opacity-60"
													: "bg-green-600 hover:bg-green-700"
											} text-white font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-green-500 focus:ring-opacity-50`}
											onClick={handleSendOTP}
											disabled={isLoadingOtp || isCoolingDown}
										>
											<EmailIcon />
											Send Code
										</button>
									</div>

									{isCoolingDown && (
										<p className="text-xs text-gray-500 text-center">
											Please wait {Math.ceil(cooldownRemaining / 1000)} seconds
											before requesting another code
										</p>
									)}
								</>
							) : (
								<>
									<div>
										<label
											htmlFor="otp"
											className="block text-sm font-medium text-gray-700 mb-1"
										>
											Enter Code
										</label>
										<input
											id="otp"
											type="text"
											name="otp"
											className="block w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-center text-lg tracking-widest"
											placeholder="123456"
											value={otp}
											onChange={(e) =>
												setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))
											}
											onKeyDown={(e) => {
												if (
													e.key === "Enter" &&
													!isVerifyingOtp &&
													otp.length === 6
												)
													handleVerifyOTP();
											}}
											maxLength={6}
										/>
									</div>

									<button
										type="button"
										className={`flex items-center justify-center w-full py-2.5 px-4 rounded-lg ${
											isVerifyingOtp || otp.length !== 6
												? "bg-blue-400 cursor-not-allowed opacity-60"
												: "bg-blue-600 hover:bg-blue-700"
										} text-white font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-opacity-50`}
										onClick={handleVerifyOTP}
										disabled={isVerifyingOtp || otp.length !== 6}
									>
										Verify Code
									</button>

									<button
										type="button"
										className="text-sm text-blue-600 hover:text-blue-800 underline"
										onClick={() => {
											setShowOtpInput(false);
											setOtp("");
										}}
									>
										← Back to email options
									</button>
								</>
							)}
							<div className="mt-2 text-xs text-gray-500">
								By signing in, we will use your email to manage your account,
								send updates, and improve our service. See our{" "}
								<Link to="/privacy" className="text-sky-dark">
									Privacy Policy
								</Link>{" "}
								for details.
							</div>
						</div>

						{!session && ENABLE_ANONYMOUS_LOGIN && (
							<div className="mt-6 pt-3 border-t border-gray-200">
								<div>
									<button
										type="button"
										className="flex items-center justify-center w-full py-2.5 px-4 rounded-lg bg-gray-100 text-gray-700 font-medium transition-colors hover:bg-gray-200 focus:outline-none focus:ring-2 focus:ring-gray-300 focus:ring-opacity-50"
										onClick={() =>
											authClient.signIn.anonymous().then(async () => {
												// Invalidate session query to refresh PageHeader
												await queryClient.invalidateQueries({
													queryKey: trpc.session.getSession.queryKey(),
												});
												router.navigate({ to: "/certifications" });
											})
										}
									>
										<GuestIcon />
										Continue as Guest
									</button>
								</div>
								<div className="text-sm text-center">
									Your progress will be saved.
								</div>
							</div>
						)}
					</div>
				</div>
			</div>
		</Layout>
	);
}
