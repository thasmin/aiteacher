import { randomUUID } from "node:crypto";
import { sql } from "bun";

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

export const createSessionCookie = async (
	userId: number,
	chapterId: number,
) => {
	const sessionId = randomUUID();
	const sessionExpires = new Date(Date.now() + 1000 * 60 * 60 * 24 * 7);
	await sql`
		INSERT INTO sessions(userId, sessionId, expires, chapterId)
		VALUES(
			${userId},
			${sessionId},
			${sessionExpires.toISOString()},
			${chapterId}
		)`;
	return { sessionId, sessionExpires };
};

export const getSession = async (sessionId: string | null | undefined) => {
	if (!sessionId || sessionId.length === 0) return null;
	const result: { id: number; userId: number; chapterId: number }[] =
		await sql`SELECT s.userId, s.chapterId FROM sessions s WHERE sessionId = ${sessionId}`;
	return result[0];
};

export const getUser = async (sessionId: string | null | undefined) => {
	if (!sessionId || sessionId.length === 0) return null;
	const result: {
		id: number;
		name: string;
		lastchapterid: number;
	}[] =
		await sql`SELECT u.id, u.name, u.lastChapterId FROM sessions s JOIN users u ON s.userId = u.id WHERE s.sessionId = ${sessionId}`;
	return result[0];
};
