import { CamelCasePlugin, Kysely, PostgresDialect } from "kysely";
import pg from "pg";
import type { DB } from "../src/lib/db/types";

const pool = new pg.Pool({
	connectionString: process.env.POSTGRES_URL,
});

export const e2eDb = new Kysely<DB>({
	dialect: new PostgresDialect({ pool }),
	plugins: [new CamelCasePlugin()],
});
