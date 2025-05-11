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
	const chaptersQuery = db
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
	const losQuery = db
		.selectFrom("learningObjectives as lo")
		.innerJoin("chapters as c", "lo.chapterId", "c.id")
		.innerJoin("titles as t", "c.titleId", "t.id")
		.where("t.slug", "=", titleSlug)
		.select(({ exists, selectFrom }) => [
			"lo.id",
			"lo.name",
			"lo.chapterId",
			exists(
				selectFrom("latestEvaluations as le")
					.whereRef("le.loId", "=", "lo.id")
					.where("le.userId", "=", session.userId)
					.select("id"),
			).as("hasEvaluation"),
		])
		.orderBy("lo.num")
		.execute();
	const [chapters, los] = await Promise.all([chaptersQuery, losQuery]);
	return chapters.map((c) => ({
		...c,
		los: los
			.filter((lo) => lo.chapterId === c.id)
			.map((lo) => ({ ...lo, hasEvaluation: !!lo.hasEvaluation })),
	}));
}
