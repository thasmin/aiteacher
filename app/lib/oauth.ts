import { Facebook, generateState } from "arctic";

export const getFacebookLoginUrl = async () => {
	const { FACEBOOK_APP_ID, FACEBOOK_APP_SECRET, ARCTIC_CALLBACK_URL } =
		process.env;
	if (!FACEBOOK_APP_ID || !FACEBOOK_APP_SECRET || !ARCTIC_CALLBACK_URL) {
		console.error("Missing Facebook login environment variables");
		return null;
	}
	const facebook = new Facebook(
		FACEBOOK_APP_ID,
		FACEBOOK_APP_SECRET,
		ARCTIC_CALLBACK_URL,
	);
	const state = generateState();
	const scopes = ["public_profile", "email"];
	return facebook.createAuthorizationURL(state, scopes);
};
