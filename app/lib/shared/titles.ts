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
