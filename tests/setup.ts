import { afterEach, vi } from "vitest";

process.env.NODE_ENV = "test";
process.env.POSTGRES_URL =
	"postgresql://test:test@localhost:7330/aiteacher_test";
process.env.LATITUDE_API_KEY = "test-api-key";
process.env.LATITUDE_PROJECT_ID = "123";
process.env.WEBSITE_URL = "http://localhost:7332";

vi.mock("../postgres/utils", () => ({
	notifyBugsnag: vi.fn(),
}));

vi.mock("../src/lib/openai/common", () => {
	return { latitude: { prompts: { run: vi.fn() } } };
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
		})),
	};
});

vi.mock("nodemailer", () => ({
	default: {
		createTransport: vi.fn().mockReturnValue({
			sendMail: vi.fn().mockResolvedValue({ messageId: "test-message-id" }),
		}),
	},
}));

afterEach(() => {
	vi.clearAllMocks();
});
