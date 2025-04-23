import { getSession } from "../auth";
import db from "../db/db";
import { generateQuestions } from "./getQuestion";

export default async function recreateQuestions(evalId: number) {
	const user = await getSession();
	if (user?.role !== "admin")
		throw new Error("Cannot recreate questions: not admin");

	// Get evaluation data using kysely
	const evalData = await db
		.selectFrom("evaluations as e")
		.innerJoin("learningObjectives as lo", "lo.id", "e.loId")
		.innerJoin("chapters as c", "lo.chapterId", "c.id")
		.innerJoin("titles as t", "c.titleId", "t.id")
		.select([
			"lo.id as loId",
			"lo.name as loName",
			"lo.description as loDescription",
			"lo.chapterId",
			"e.id as evalId",
			"c.num as chapterNum",
			"c.name as chapterName",
			"t.id as titleId",
			"t.name as titleName",
			"t.author",
		])
		.where("e.id", "=", evalId)
		.executeTakeFirst();

	if (!evalData) throw new Error("Cannot recreate questions: no eval found");

	// Delete existing questions
	await db
		.deleteFrom("questions")
		.where("evalId", "=", evalData.evalId)
		.execute();

	return generateQuestions(evalId, { score: null, feedback: null });
}
