import { randomUUID } from "node:crypto";
import { Database } from "bun:sqlite";
import type { AstroCookies } from "astro";

export const getChapterContent = async (chapter: {
	titleId: number;
	num: number;
}) => {
	const contentFile = Bun.file(
		`./src/titles/${chapter.titleId}/${chapter.num}.md`,
	);
	return (await contentFile.exists()) ? await contentFile.text() : null;
};

export const createSessionCookie = (
	context: { cookies: AstroCookies },
	userId: number,
) => {
	const db = new Database("data/aiteacher.db", { strict: true });
	db.exec("PRAGMA journal_mode = WAL;");
	const sessionId = randomUUID();
	const sessionExpires = new Date(Date.now() + 1000 * 60 * 60 * 24 * 7);
	db.exec("INSERT INTO sessions(userId, sessionId, expires) VALUES(?, ?, ?)", [
		userId,
		sessionId,
		sessionExpires.toISOString(),
	]);
	context.cookies.set("aitSession", sessionId, {
		path: "/",
		httpOnly: true,
		secure: process.env.NODE_ENV === "production",
		sameSite: "lax",
		expires: sessionExpires,
	});
	return sessionId;
};

export const getUser = (sessionId: string | null | undefined) => {
	if (!sessionId || sessionId.length === 0) return null;
	const db = new Database("data/aiteacher.db", { strict: true });
	return db
		.query<{ rowid: number; name: string }, { sessionId: string }>(
			"SELECT u.rowid, u.name FROM sessions s JOIN users u WHERE sessionId = :sessionId",
		)
		.get({ sessionId });
};
