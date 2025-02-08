export const prerender = false;

import { Database } from "bun:sqlite";
import type { APIRoute } from "astro";
import getQuestion from "../lib/openai/getQuestion";
import { z } from "zod";

export const GET: APIRoute = async (context) => {
	const url = new URL(context.request.url);
	const loIdParam = z
		.string()
		.regex(/^\d+$/)
		.transform(Number)
		.safeParse(url.searchParams.get("loId"));
	if (loIdParam.success === false) {
		console.error(loIdParam.error);
		return new Response(
			JSON.stringify({ result: "error", error: "No loId provided" }),
			{ status: 400, headers: { "content-type": "application/json" } },
		);
	}

	const db = new Database("data/aiteacher.db", { strict: true });
	db.exec("PRAGMA journal_mode = WAL;");
	db.exec("DELETE FROM questions WHERE loId = ?", [loIdParam.data]);
	const question = getQuestion(loIdParam.data);
	if (!question) {
		return new Response(
			JSON.stringify({ result: "error", error: "No question found" }),
			{ status: 400, headers: { "content-type": "application/json" } },
		);
	}
	return new Response(JSON.stringify({ result: "ok" }), {
		headers: { "content-type": "application/json" },
	});
};
