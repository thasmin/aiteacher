import { CamelCasePlugin, Kysely, PostgresDialect } from "kysely";
import { Pool } from "pg";
import type { DB } from "./types";

export const dialect = new PostgresDialect({
	pool: new Pool({ connectionString: process.env.POSTGRES_URL }),
});

export default new Kysely<DB>({
	dialect,
	plugins: [new CamelCasePlugin()],
});
