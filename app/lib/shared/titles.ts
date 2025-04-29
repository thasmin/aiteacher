import { getSession } from "../auth";
import db from "../db/db";

export async function getAllTitles() {
	const session = await getSession();
	if (!session) throw new Error("Unauthorized: No session found");
	return db
		.selectFrom("titles")
		.select(["id", "name", "author"])
		.orderBy("name")
		.execute();
}

export async function getTitle(titleId: number) {
	return db
		.selectFrom("titles")
		.select(["id", "name"])
		.where("id", "=", titleId)
		.executeTakeFirstOrThrow();
}

export async function getChaptersByTitle(titleId: number) {
	const session = await getSession();
	if (!session) throw new Error("Unauthorized: No session found");
	return db
		.selectFrom("chapters")
		.select(["id", "titleId", "num", "name"])
		.where("titleId", "=", titleId)
		.orderBy("num")
		.execute();
}

export async function getTitleAssessments(titleId: number) {
	const session = await getSession();
	if (!session) throw new Error("Unauthorized: No session found");
	return db
		.selectFrom("chapters as c")
		.leftJoin("chapterScores as cs", (join) =>
			join
				.onRef("c.id", "=", "cs.chapterId")
				.on("cs.userId", "=", session.userId),
		)
		.innerJoin("hasAccess as acc", (join) =>
			join
				.onRef("c.id", "=", "acc.chapterId")
				.on("acc.userId", "=", session.userId),
		)
		.select([
			"id as chapterId",
			"name as chapterName",
			"num as chapterNum",
			"score",
			"hasAccess",
		])
		.where("titleId", "=", titleId)
		.orderBy("c.num")
		.execute();
}
