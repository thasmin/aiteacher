import { CamelCasePlugin, Kysely, PostgresDialect } from "kysely";
import pg from "pg";
import { logError } from "../../../postgres/utils";
import type { DB } from "./types";

const pool = new pg.Pool({ connectionString: process.env.POSTGRES_URL });

// In test mode, suppress verbose connection termination errors
if (process.env.NODE_ENV === "test") {
	pool.on("error", (err) => {
		// Silently ignore "terminating connection" errors in test mode
		if (!err.message?.includes("terminating connection")) {
			logError("Unexpected pool error:", err);
		}
	});
}

export const dialect = new PostgresDialect({ pool });

export default new Kysely<DB>({
	dialect,
	plugins: [new CamelCasePlugin()],
});
