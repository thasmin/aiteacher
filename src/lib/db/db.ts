import { neon } from "@neondatabase/serverless";
import { CamelCasePlugin, Kysely } from "kysely";
import { NeonDialect } from "kysely-neon";
import type { DB } from "./types";

const connectionString = process.env.POSTGRES_URL;
if (!connectionString) {
	throw new Error("POSTGRES_URL environment variable is required");
}

const sql = neon(connectionString);

export const dialect = new NeonDialect({ neon: sql });

export default new Kysely<DB>({
	dialect,
	plugins: [new CamelCasePlugin()],
});
