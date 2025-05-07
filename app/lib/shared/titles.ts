import { getSession } from "../auth";
import db from "../db/db";

export async function getAllTitles() {
	const session = await getSession();
	if (!session) throw new Error("Unauthorized: No session found");
	return db
		.selectFrom("titles")
		.select(["id", "name"])
		.orderBy("name")
		.execute();
}

export async function getTitle(slug: string) {
	return db
		.selectFrom("titles")
		.select(["id", "name"])
		.where("slug", "=", slug)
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

export async function getTitleAssessments(titleSlug: string) {
	const session = await getSession();
	if (!session) throw new Error("Unauthorized: No session found");
	return db
		.selectFrom("chapters as c")
		.innerJoin("titles as t", "c.titleId", "t.id")
		.innerJoin("hasAccess as acc", (join) =>
			join
				.onRef("c.id", "=", "acc.chapterId")
				.on("acc.userId", "=", session.userId),
		)
		.leftJoin("chapterScores as cs", (join) =>
			join
				.onRef("c.id", "=", "cs.chapterId")
				.on("cs.userId", "=", session.userId),
		)
		.select([
			"c.id",
			"c.slug",
			"c.name",
			"c.num",
			"c.description",
			"t.slug as titleSlug",
			"score",
			"hasAccess",
		])
		.where("t.slug", "=", titleSlug)
		.orderBy("c.num")
		.execute();
}
