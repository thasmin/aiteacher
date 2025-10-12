import { CamelCasePlugin, Kysely, PostgresDialect } from "kysely";
import pg from "pg";
import type { DB } from "./types";

const pool = new pg.Pool({ connectionString: process.env.POSTGRES_URL });

export const dialect = new PostgresDialect({ pool });

export default new Kysely<DB>({
	dialect,
	plugins: [new CamelCasePlugin()],
});
