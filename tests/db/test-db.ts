import { CamelCasePlugin, Kysely, PostgresDialect } from "kysely";
import pg from "pg";
import type { DB } from "../../src/lib/db/types";

const TEST_DB_CONFIG = {
	host: process.env.TEST_DB_HOST || "localhost",
	port: Number(process.env.TEST_DB_PORT) || 7330,
	user: process.env.TEST_DB_USER || "test",
	password: process.env.TEST_DB_PASSWORD || "test",
	database: process.env.TEST_DB_NAME || "aiteacher_test",
};

export const testDb = new Kysely<DB>({
	dialect: new PostgresDialect({
		pool: new pg.Pool(TEST_DB_CONFIG),
	}),
	plugins: [new CamelCasePlugin()],
});
