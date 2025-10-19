import { afterEach, vi } from "vitest";

process.env.NODE_ENV = "test";

// Only set defaults if not already set (allows CI environments to override)
if (!process.env.POSTGRES_URL) {
	process.env.POSTGRES_URL =
		"postgresql://test:test@localhost:7330/aiteacher_test";
}
if (!process.env.LATITUDE_API_KEY) {
	process.env.LATITUDE_API_KEY = "test-api-key";
}
if (!process.env.LATITUDE_PROJECT_ID) {
	process.env.LATITUDE_PROJECT_ID = "123";
}
if (!process.env.WEBSITE_URL) {
	process.env.WEBSITE_URL = "http://localhost:7332";
}

vi.mock("@bugsnag/js", () => ({ default: { notify: vi.fn() } }));

vi.mock("@tanstack/react-start/server", () => ({ getRequestHeaders: vi.fn() }));

vi.mock("../postgres/utils", async () => {
	const actual = await vi.importActual("../postgres/utils");
	return { ...actual, notifyBugsnag: vi.fn().mockReturnValue(null) };
});

vi.mock("../src/lib/openai/common", () => {
	return {
		openai: {
			responses: {
				parse: vi.fn(),
				stream: vi.fn(),
			},
		},
		zodTextFormat: vi.fn().mockReturnValue({
			type: "json_schema",
			json_schema: {},
		}),
	};
});

vi.mock("../src/lib/auth", () => ({
	getSession: vi.fn(),
	auth: {
		api: {
			signInAnonymous: vi.fn(),
			getSession: vi.fn(),
		},
	},
}));

vi.mock("pg-boss", () => {
	return {
		default: vi.fn().mockImplementation(() => ({
			start: vi.fn().mockResolvedValue(undefined),
			stop: vi.fn().mockResolvedValue(undefined),
			send: vi.fn().mockResolvedValue("job-id"),
			createQueue: vi.fn().mockResolvedValue(undefined),
			work: vi.fn().mockResolvedValue(undefined),
			on: vi.fn(),
		})),
	};
});

vi.mock("resend", () => ({
	Resend: vi.fn().mockReturnValue({
		emails: vi.fn().mockReturnValue({
			send: vi.fn().mockResolvedValue({ data: { id: "test-message-id" } }),
		}),
	}),
}));

vi.mock("bun", () => ({
	RedisClient: vi.fn(),
}));

afterEach(() => {
	vi.clearAllMocks();
});
