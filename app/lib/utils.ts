import { randomUUID } from "node:crypto";
import { getCookie } from "@tanstack/react-start/server";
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
		INSERT INTO sessions(user_id, session_id, expires, chapter_id)
		VALUES(
			${userId},
			${sessionId},
			${sessionExpires.toISOString()}::timestamptz,
			${chapterId}
		)`;
	return { sessionId, sessionExpires };
};

export const getSession = async (sessionId: string | null | undefined) => {
	if (!sessionId || sessionId.length === 0) return null;
	const result: { user_id: number; title_id: number; chapter_id: number }[] =
		await sql`
			SELECT s.user_id, s.chapter_id, c.title_id
			FROM sessions s LEFT JOIN chapters c on s.chapter_id = c.id
			WHERE session_id = ${sessionId}`;
	if (!result[0]) return null;
	return {
		userId: result[0].user_id,
		titleId: result[0].title_id,
		chapterId: result[0].chapter_id,
	};
};

export type SessionData = {
	userId: number;
	titleId: number;
	chapterId: number;
};

export function withSession<Args extends unknown[], Return>(
	fn: (sessionData: SessionData, ...args: Args) => Return,
) {
	return async (...args: Args) => {
		const session = await getSession(getCookie("aitSession"));
		if (!session) throw new Error("No user found");
		fn(session, ...args);
	};
}

export const getUser = async (sessionId: string | null | undefined) => {
	if (!sessionId || sessionId.length === 0) return null;
	const result: {
		id: number;
		name: string;
		last_chapter_id: number;
		role: string;
		stripe_customer_id: string | null;
	}[] = await sql`
		SELECT u.id, u.name, u.last_chapter_id, u.role, u.stripe_customer_id
		FROM sessions s JOIN users u ON s.user_id = u.id
		WHERE s.session_id = ${sessionId}`;
	return {
		id: result[0].id,
		name: result[0].name,
		lastChapterId: result[0].last_chapter_id,
		role: result[0].role,
		stripe_customer_id: result[0].stripe_customer_id,
	};
};
