import { randomUUID } from "node:crypto";
import { Database } from "bun:sqlite";
import { setCookie } from "@tanstack/start/server";

export const getChapterContent = async (chapter: {
	titleId: number;
	num: number;
}) => {
	const fileLoc = `./app/lib/titles/${chapter.titleId}/${chapter.num}.md`;
	const contentFile = Bun.file(fileLoc);
	if (!(await contentFile.exists()))
		throw new Error(
			`RAG for title id ${chapter.titleId} chapter ${chapter.num} does not exist at ${fileLoc}`,
		);
	return (await contentFile.exists()) ? await contentFile.text() : null;
};

export const createSessionCookie = (userId: number) => {
	const db = new Database("data/aiteacher.db", { strict: true });
	db.exec("PRAGMA journal_mode = WAL;");
	const sessionId = randomUUID();
	const sessionExpires = new Date(Date.now() + 1000 * 60 * 60 * 24 * 7);
	db.exec("INSERT INTO sessions(userId, sessionId, expires) VALUES(?, ?, ?)", [
		userId,
		sessionId,
		sessionExpires.toISOString(),
	]);
	return { sessionId, sessionExpires };
};

export const getSession = (sessionId: string | null | undefined) => {
	if (!sessionId || sessionId.length === 0) return null;
	const db = new Database("data/aiteacher.db", { strict: true });
	db.exec("PRAGMA journal_mode = WAL;");
	return db
		.query<
			{ rowid: number; userId: number; chapterId: number },
			{ sessionId: string }
		>(
			"SELECT s.userId, s.chapterId FROM sessions s WHERE sessionId = :sessionId",
		)
		.get({ sessionId });
};

export const getUser = (sessionId: string | null | undefined) => {
	if (!sessionId || sessionId.length === 0) return null;
	const db = new Database("data/aiteacher.db", { strict: true });
	db.exec("PRAGMA journal_mode = WAL;");
	return db
		.query<
			{ rowid: number; name: string; lastChapterId: number },
			{ sessionId: string }
		>(
			"SELECT u.rowid, u.name, u.lastChapterId FROM sessions s JOIN users u WHERE sessionId = :sessionId",
		)
		.get({ sessionId });
};
