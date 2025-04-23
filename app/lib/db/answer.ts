import db from "./db";

interface GetAnswer {
	titleId: number;
	titleName: string;
	author: string;
	chapterId: number;
	chapterNum: number;
	loId: number;
	loName: string;
	loDescription: string;
	questionId: number;
	questionText: string;
	answerId: number;
	answerText: string;
}

export const getAnswer = async (answerId: number) => {
	const result = await db
		.selectFrom("answers as a")
		.innerJoin("questions as q", "a.questionId", "q.id")
		.innerJoin("evaluations as e", "q.evalId", "e.loId")
		.innerJoin("learningObjectives as lo", "e.loId", "lo.id")
		.innerJoin("chapters as c", "lo.chapterId", "c.id")
		.innerJoin("titles as t", "c.titleId", "t.id")
		.select([
			"a.id as answerId",
			"a.answerText",
			"q.id as questionId",
			"q.text as questionText",
			"lo.id as loId",
			"lo.name as loName",
			"lo.description as loDescription",
			"c.id as chapterId",
			"c.num as chapterNum",
			"t.id as titleId",
			"t.name as titleName",
			"author",
		])
		.where("a.id", "=", answerId)
		.executeTakeFirst();
	if (!result) return null;
	return result as unknown as GetAnswer;
};
