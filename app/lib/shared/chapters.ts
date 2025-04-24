import db from "../db/db";

export async function getChapter(chapterId: number) {
	return db
		.selectFrom("chapters as c")
		.innerJoin("titles as t", "c.titleId", "t.id")
		.select([
			"t.id as titleId",
			"t.name as titleName",
			"author",
			"c.id as chapterId",
			"c.num as chapterNum",
			"c.name as chapterName",
		])
		.where("c.id", "=", chapterId)
		.executeTakeFirstOrThrow();
}
