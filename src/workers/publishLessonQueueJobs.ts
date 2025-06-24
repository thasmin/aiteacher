import { log, logError } from "../../postgres/utils";
import db from "../lib/db/db";
import { getBoss } from "./pgBoss";

async function publishTestJob(email: string) {
	try {
		const assessment = await db
			.selectFrom("users as u")
			.innerJoin("chapterAssessments as ca", "u.id", "ca.userId")
			.innerJoin("learningObjectives as lo", "ca.chapterId", "lo.chapterId")
			.where("u.email", "=", email)
			.orderBy("ca.createdAt", "asc")
			.limit(1)
			.select(["lo.id as loId", "u.id as userId"])
			.executeTakeFirst();

		if (!assessment) {
			logError(`No chapter assessments found for email: ${email}`);
			process.exit(1);
		}
		const { loId, userId } = assessment;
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
