import { useEffect, useState } from "react";
import * as z from "zod/v4";
import { notifyBugsnag } from "../../../postgres/utils";
import { authClient } from "../authClient";
import { toError } from "../errors";

export const COOLDOWN_PERIOD_MS = 30 * 1000; // 1 minute cooldown between requests
export const LAST_SENT_TIME_KEY = "magic_link_last_sent_time";

export enum RateLimitStatus {
	SUCCESS = "success",
	COOLDOWN = "cooldown",
	EMPTY_EMAIL = "empty_email",
}

export interface RateLimitResult {
	status: RateLimitStatus;
	message: string;
}

export const getLastSentTime = (): number => {
	try {
		const lastSentTime = localStorage.getItem(LAST_SENT_TIME_KEY);
		if (!lastSentTime) return 0;
		const parsed = Number.parseInt(lastSentTime, 10);
		return Number.isNaN(parsed) ? 0 : parsed;
	} catch {
		return 0;
	}
};

export const recordSentTime = (): void => {
	try {
		localStorage.setItem(LAST_SENT_TIME_KEY, Date.now().toString());
	} catch (e) {
		notifyBugsnag("Failed to record sent time:", toError(e));
	}
};

export const calculateCooldownRemaining = (): number => {
	const lastSentTime = getLastSentTime();
	if (!lastSentTime) return 0;
	const elapsed = Date.now() - lastSentTime;
	return Math.max(0, COOLDOWN_PERIOD_MS - elapsed);
};

export const validateEmail = (email: string): boolean => {
	return z.string().email().safeParse(email).success;
};

export const checkRateLimitStatus = (
	cooldownRemaining: number,
): RateLimitResult => {
	if (cooldownRemaining > 0) {
		const secondsRemaining = Math.ceil(cooldownRemaining / 1000);
		return {
			status: RateLimitStatus.COOLDOWN,
			message: `Please wait ${secondsRemaining} seconds before requesting another magic link.`,
		};
	}

	return {
		status: RateLimitStatus.SUCCESS,
		message: "Rate limit check passed",
	};
};

const useMagicLinkRateLimiter = () => {
	const [cooldownRemaining, setCooldownRemaining] = useState<number>(0);

	useEffect(() => {
		const remaining = calculateCooldownRemaining();
		if (remaining > 0) setCooldownRemaining(remaining);
	}, []);

	useEffect(() => {
		if (cooldownRemaining <= 0) return;
		const timer = setInterval(() => {
			setCooldownRemaining(calculateCooldownRemaining());
		}, 250);
		return () => clearInterval(timer);
	}, [cooldownRemaining]);

	const checkRateLimit = (): RateLimitResult => {
		return checkRateLimitStatus(cooldownRemaining);
	};

	const sendMagicLink = async (
		email: string,
		callbackURL: string,
	): Promise<{ success: boolean; message: string }> => {
		if (!validateEmail(email)) {
			return {
				success: false,
				message: "Please enter a valid email address.",
			};
		}

		const result = checkRateLimit();
		if (result.status !== RateLimitStatus.SUCCESS) {
			return {
				success: false,
				message: result.message,
			};
		}

		try {
			const response = await authClient.signIn.magicLink({
				email,
				callbackURL,
			});
			if (response.error) {
				return {
					success: false,
					message: "There was an error sending the magic link email.",
				};
			}
			recordSentTime();
			setCooldownRemaining(COOLDOWN_PERIOD_MS);
			return {
				success: true,
				message: "Magic link sent! Check your email.",
			};
		} catch (error) {
			notifyBugsnag("Error sending magic link", toError(error));
			return {
				success: false,
				message: "There was an error sending the magic link email.",
			};
		}
	};

	return {
		cooldownRemaining,
		isCoolingDown: cooldownRemaining > 0,
		sendMagicLink,
	};
};

export default useMagicLinkRateLimiter;
