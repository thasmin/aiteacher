import Bugsnag from "@bugsnag/js";
import PgBoss from "pg-boss";
import { logError } from "../../postgres/utils";

const connectionString = process.env.POSTGRES_URL;
if (!connectionString) {
	throw new Error("POSTGRES_URL environment variable is required for pg-boss");
}

export const getBoss = async (): Promise<PgBoss> => {
	const boss = new PgBoss({ connectionString });
	boss.on("error", (error) => {
		logError("PgBoss error:", error);
		Bugsnag.notify(error);
	});
	await boss.start();
	return boss;
};
