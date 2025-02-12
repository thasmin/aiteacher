import type { APIRoute } from "astro";
import { Database } from "bun:sqlite";
import crypto from "node:crypto";
import nodemailer from "nodemailer";
import type SMTPConnection from "nodemailer/lib/smtp-connection";

export const POST: APIRoute = async (context) => {
	const formData = await context.request.formData();
	const email = formData.get("email");
	if (!email || typeof email !== "string" || email.length === 0) {
		return new Response("Email is required", { status: 400 });
	}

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
	db.exec("INSERT INTO loginTokens (userId, token, expires) VALUES (?, ?, ?)", [
		userId,
		token,
		Date.now() + 1000 * 60 * 60 * 24 * 7,
	]);

	const magicLink = `${process.env.WEBSITE_URL}/api/auth/magic/${token}`;
	await transporter.sendMail({
		from: '"AI Teacher" <dan@axelby.com>',
		to: email,
		subject: "Your AI Teacher Sign-in Link",
		text: `Click here to sign in: ${magicLink}`,
		html: `<a href="${magicLink}">Click here to sign in</a>`,
	});

	return context.redirect("/");
};
