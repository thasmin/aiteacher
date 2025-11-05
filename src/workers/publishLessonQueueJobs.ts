import { log, logError } from "../../postgres/utils";
import db from "../lib/db/db";
import { getBoss } from "./pgBoss";

async function publishTestJob(email: string) {
	try {
		const evaluation = await db
			.selectFrom("users as u")
			.innerJoin("evaluations as e", "u.id", "e.userId")
			.where("u.email", "=", email)
			.where("e.loId", "is not", null)
			.orderBy("e.createdAt", "asc")
			.limit(1)
			.select(["e.loId as loId", "u.id as userId"])
			.executeTakeFirst();

		if (!evaluation || !evaluation.loId) {
			logError(`No evaluations found for email: ${email}`);
			process.exit(1);
		}
		const { loId, userId } = evaluation;
		log("Publishing test job for learning objective ID:", loId, userId);
		const boss = await getBoss();
		await boss.createQueue("llm-queue");
		await boss.send({
			name: "llm-queue",
			data: { query: "lessons", loId, userId, timestamp: Date.now() },
		});
		log("Test job published successfully.");
		process.exit(0);
	} catch (error) {
		logError("Fatal error:", error);
		process.exit(1);
	}
}

const email = process.argv[2];
if (!email) {
	log("Usage: bun run publish-test-jobs <email>");
	process.exit(1);
}
await publishTestJob(email);
