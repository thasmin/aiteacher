import { CamelCasePlugin, Kysely, PostgresDialect } from "kysely";
import pg from "pg";
import type { DB } from "./types";

const pool = new pg.Pool({
	connectionString: process.env.POSTGRES_URL,
	max: 20, // Maximum number of clients in the pool
	idleTimeoutMillis: 30000, // Close idle clients after 30 seconds
	connectionTimeoutMillis: 10000, // Timeout after 10 seconds when trying to connect
	allowExitOnIdle: true, // Allow the pool to close when all clients are idle
});

export const dialect = new PostgresDialect({ pool });

export default new Kysely<DB>({
	dialect,
	plugins: [new CamelCasePlugin()],
});
