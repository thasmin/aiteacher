import type { Page } from "@playwright/test";
import { sql } from "kysely";
import db from "./e2e-db";

export async function loginAsGuest(page: Page) {
	await page.goto("/login");
	await page.waitForLoadState("networkidle");
	const guestButton = page.locator('button:has-text("Continue as Guest")');
	await guestButton.waitFor({ state: "visible", timeout: 10000 });
	await guestButton.click();
	await page.waitForURL(/\/certifications/);
}

/**
 * Create a user in the database and authenticate as them in the browser
 * Uses the guest login flow then converts the anonymous user to a real user
 */
export async function loginAsUser(
	page: Page,
	overrides: {
		email?: string;
		name?: string;
		role?: string;
	} = {},
) {
	const uniqueId = `${Date.now()}-${Math.random().toString(36).substring(2, 11)}`;

	// Use guest login to create a real authenticated session
	await loginAsGuest(page);

	// Get the session token from cookies
	const cookies = await page.context().cookies();
	const sessionCookie = cookies.find(
		(c) => c.name === "better-auth.session_token",
	);

	if (!sessionCookie) {
		throw new Error(
			`No session cookie found after guest login. Found cookies: ${cookies.map((c) => c.name).join(", ")}`,
		);
	}

	// Extract the token from the cookie (format is "token.signature")
	const sessionToken = sessionCookie.value.split(".")[0];

	// Look up the session by token
	const guestSession = await db
		.selectFrom("sessions")
		.selectAll()
		.where("token", "=", sessionToken)
		.executeTakeFirst();

	if (!guestSession) {
		throw new Error(
			`No session found in database with token from cookie: ${sessionToken}`,
		);
	}

	const userId = guestSession.userId;

	// Update the anonymous user to be a real user with custom properties
	const email = overrides.email || `test-${uniqueId}@example.com`;
	const name = overrides.name || "Test User";
	const role = overrides.role || "student";

	await sql`UPDATE users
		SET email = ${email},
		    name = ${name},
		    role = ${role},
		    is_anonymous = false,
		    "emailVerified" = true
		WHERE id = ${userId}`.execute(db);

	// Get the updated user
	const user = await db
		.selectFrom("users")
		.where("id", "=", userId)
		.selectAll()
		.executeTakeFirstOrThrow();

	return { user, session: guestSession };
}
