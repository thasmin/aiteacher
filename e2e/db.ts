import { CamelCasePlugin, Kysely, PostgresDialect } from "kysely";
import pg from "pg";
import type { DB } from "../src/lib/db/types";

// Default to the E2E test database connection
const E2E_POSTGRES_URL =
	process.env.POSTGRES_URL ||
	"postgresql://e2e_test:e2e_test@localhost:7340/aiteacher_e2e";

const pool = new pg.Pool({
	connectionString: E2E_POSTGRES_URL,
	max: 5, // Limit connections to avoid exhausting the pool
	idleTimeoutMillis: 10000, // Close idle connections after 10s
});

export const e2eDb = new Kysely<DB>({
	dialect: new PostgresDialect({ pool }),
	plugins: [new CamelCasePlugin()],
});
