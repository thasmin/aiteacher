import { getSession } from "../auth";
import db from "../db/db";

export async function getChapter(titleSlug: string, chapterSlug: string) {
	const session = await getSession();
	return db
		.selectFrom("chapters as c")
		.innerJoin("titles as t", "c.titleId", "t.id")
		.leftJoin("chapterAssessments as ca", (join) =>
			join
				.onRef("ca.chapterId", "=", "c.id")
				.on("ca.userId", "=", session?.userId ?? ""),
		)
		.select([
			"t.id as titleId",
			"t.slug as titleSlug",
			"t.name as titleName",
			"c.id as chapterId",
			"c.slug as chapterSlug",
			"c.num as chapterNum",
			"c.name as chapterName",
			"c.question",
			"ca.score",
		])
		.where("t.slug", "=", titleSlug)
		.where("c.slug", "=", chapterSlug)
		.executeTakeFirstOrThrow();
}
