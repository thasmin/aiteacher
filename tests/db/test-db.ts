import { CamelCasePlugin, Kysely, PostgresDialect } from "kysely";
import pg from "pg";
import type { DB } from "../../src/lib/db/types";

// Parse POSTGRES_URL if available (for CI environments), otherwise use individual env vars
const getDbConfig = () => {
	const postgresUrl = process.env.POSTGRES_URL;

	if (postgresUrl) {
		// Parse PostgreSQL URL: postgresql://user:password@host:port/database
		const url = new URL(postgresUrl);
		return {
			host: url.hostname,
			port: Number.parseInt(url.port || "5432", 10),
			user: url.username,
			password: url.password,
			database: url.pathname.slice(1), // Remove leading slash
		};
	}

	// Fallback to individual environment variables (for local development)
	return {
		host: process.env.TEST_DB_HOST || "localhost",
		port: Number(process.env.TEST_DB_PORT) || 7330,
		user: process.env.TEST_DB_USER || "test",
		password: process.env.TEST_DB_PASSWORD || "test",
		database: process.env.TEST_DB_NAME || "aiteacher_test",
	};
};

const TEST_DB_CONFIG = getDbConfig();

export const testDialect = new PostgresDialect({
	pool: new pg.Pool(TEST_DB_CONFIG),
});

export const testDb = new Kysely<DB>({
	dialect: testDialect,
	plugins: [new CamelCasePlugin()],
});
