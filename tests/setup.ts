import { afterEach, vi } from "vitest";

process.env.NODE_ENV = "test";
process.env.POSTGRES_URL =
	"postgresql://test:test@localhost:7330/aiteacher_test";
process.env.LATITUDE_API_KEY = "test-api-key";
process.env.LATITUDE_PROJECT_ID = "123";
process.env.WEBSITE_URL = "http://localhost:7332";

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
