import { Database } from "bun:sqlite";
import { createServerFn } from "@tanstack/start";
import { getCookie } from "@tanstack/start/server";
import { getUser } from "./utils";

export const loadUser = createServerFn({
	method: "GET",
}).handler(() => {
	return getUser(getCookie("aitSession") ?? null);
});

interface TitleData {
	titleId: number;
	titleName: string;
	author: string;
	chapterId: number;
	chapterNum: number;
	chapterName: string;
}

export const loadTitle = createServerFn({ method: "GET" })
	.validator((chapterId: number) => chapterId)
	.handler(async (ctx) => {
		const db = new Database("data/aiteacher.db", { strict: true });
		db.exec("PRAGMA journal_mode = WAL;");
		const titleData = db
			.query<TitleData, { chapterId: number }>(
				"SELECT t.rowid, t.name titleName, author, c.rowid chapterId FROM titles t JOIN chapters c ON c.titleId = t.rowid WHERE c.rowid = :chapterId",
			)
			.get({ chapterId: ctx.data });
		if (!titleData) console.error("No title data found");
		return titleData;
	});
