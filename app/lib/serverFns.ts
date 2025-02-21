import { Database } from "bun:sqlite";
import crypto from "node:crypto";
import { createServerFn } from "@tanstack/start";
import { getCookie } from "@tanstack/start/server";
import nodemailer from "nodemailer";
import type SMTPConnection from "nodemailer/lib/smtp-connection";
import { getSession, getUser } from "./utils";
import { isUserSubscribed } from "./stripe";

export const loadUser = createServerFn({
	method: "GET",
}).handler(async () => {
	const session = getSession(getCookie("aitSession"));
	const user = getUser(getCookie("aitSession"));
	if (!user || !session) return { session: null, user: null };
	const isSubscribed = await isUserSubscribed(user.rowid);
	return { session, user: { ...user, ...isSubscribed } };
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
				[
					"SELECT t.rowid, t.name titleName, author, c.rowid chapterId, c.num chapterNum, c.name chapterName",
					"FROM titles t JOIN chapters c ON c.titleId = t.rowid WHERE c.rowid = :chapterId",
				].join(" "),
			)
			.get({ chapterId: ctx.data });
		if (!titleData) console.error("No title data found");
		return titleData;
	});

export const sendMagicLink = createServerFn({
	method: "POST",
})
	.validator((data) => {
		if (!(data instanceof FormData)) throw new Error("Invalid form data");
		const email = data.get("email");
		if (!email) throw new Error("Email is required");
		return { email: email.toString() };
	})
	.handler(async ({ data: { email } }) => {
		const transporter = nodemailer.createTransport({
			host: process.env.SMTP_HOST,
			port: process.env.SMTP_PORT,
			auth: {
				user: process.env.SMTP_USER,
				pass: process.env.SMTP_PASS,
			},
		} as SMTPConnection.Options);

		const token = crypto.randomBytes(32).toString("hex");
		const db = new Database("data/aiteacher.db", { strict: true });
		db.exec("PRAGMA journal_mode = WAL;");
		const userId = db
			.query<{ rowid: number }, { email: string }>(
				"SELECT rowid FROM users WHERE email = :email",
			)
			.get({ email })?.rowid;
		if (!userId) {
			return new Response("Invalid email", { status: 400 });
		}
		db.exec(
			"INSERT INTO loginTokens (userId, token, expires) VALUES (?, ?, ?)",
			[userId, token, Date.now() + 1000 * 60 * 60 * 24 * 7],
		);

		const magicLink = `${process.env.WEBSITE_URL}/magic/${token}`;
		await transporter.sendMail({
			from: '"AI Teacher" <dan@axelby.com>',
			to: email,
			subject: "Your AI Teacher Sign-in Link",
			text: `Click here to sign in: ${magicLink}`,
			html: `<a href="${magicLink}">Click here to sign in</a>`,
		});
	});
