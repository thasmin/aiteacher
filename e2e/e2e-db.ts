import { CamelCasePlugin, Kysely, PostgresDialect } from "kysely";
import pg from "pg";
import type { DB } from "../src/lib/db/types";

const E2E_POSTGRES_URL =
	"postgresql://e2e_test:e2e_test@localhost:7340/aiteacher_e2e";

const pool = new pg.Pool({
	connectionString: E2E_POSTGRES_URL,
	max: 20, // Increase pool size for e2e tests
});

export const dialect = new PostgresDialect({ pool });

export default new Kysely<DB>({
	dialect,
	plugins: [new CamelCasePlugin()],
});
