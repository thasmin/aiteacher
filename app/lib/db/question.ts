import db from "./db";

export async function getDBQuestions(loId: number) {
	const questions = await db
		.selectFrom("learningObjectives as lo")
		.leftJoin("evaluations as e", "lo.id", "e.loId")
		.leftJoin("questions as q", "e.id", "q.evalId")
		.leftJoin("answers as a", "q.id", "a.questionId")
		.innerJoin("chapters as c", "lo.chapterId", "c.id")
		.innerJoin("titles as t", "c.titleId", "t.id")
		.select([
			"lo.id as loId",
			"lo.name as loName",
			"lo.description as loDescription",
			"e.id as evalId",
			"lo.chapterId",
			"q.id as questionId",
			"q.text as questionText",
			"q.type as questionType",
			"q.options",
			"q.correctOption",
			"a.id as answerId",
			"a.answerText",
			"a.selectedOption",
			"a.isCorrect",
			"a.feedback",
			"a.score",
			"c.num as chapterNum",
			"c.name as chapterName",
			"t.id as titleId",
			"t.name as titleName",
			"t.author as author",
		])
		.where("lo.id", "=", loId)
		.orderBy("q.id", "desc")
		.orderBy("a.id", "desc")
		.limit(1)
		.execute();
	return questions;
}
