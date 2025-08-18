import { createServerFileRoute } from "@tanstack/react-start/server";
import { getSession } from "../../lib/auth";
import db from "../../lib/db/db";

export const ServerRoute = createServerFileRoute("/api/electric/$").methods({
	GET: async ({ request, params }) => {
		if (!params._splat) return new Response("Invalid splat", { status: 400 });
		const [_feedback, titleSlug, chapterSlug, loSlug] =
			params._splat.split("/");
		if (!titleSlug || !chapterSlug || !loSlug)
			return new Response("Invalid route parameter format", { status: 400 });
		const session = await getSession();
		if (!session) return new Response("Unauthorized", { status: 401 });

		const answerIds = await db
			.selectFrom("learningObjectives as lo")
			.innerJoin("chapters as c", "lo.chapterId", "c.id")
			.innerJoin("titles as t", "c.titleId", "t.id")
			.innerJoin("latestEvaluations as e", "lo.id", "e.loId")
			.innerJoin("questions as q", "e.id", "q.evalId")
			.innerJoin("answers as a", "q.id", "a.questionId")
			.select("a.id as answerId")
			.where("lo.slug", "=", loSlug)
			.where("c.slug", "=", chapterSlug)
			.where("t.slug", "=", titleSlug)
			.where("e.userId", "=", session.userId)
			.orderBy("e.id", "desc")
			.execute()
			.then((rows) => rows.map((row) => row.answerId));
		if (answerIds.length === 0)
			return new Response("No answers found", { status: 404 });

		const originUrl = new URL("http://localhost:7331/v1/shape");
		originUrl.searchParams.set("table", "answers");
		originUrl.searchParams.set("where", `id in (${answerIds.join(",")})`);
		originUrl.searchParams.set(
			"columns",
			"id,question_id,answer_text,selected_option,is_correct,score,feedback,is_complete",
		);
		const requestUrl = new URL(request.url);
		requestUrl.searchParams.forEach((value, key) => {
			if (["live", "handle", "offset", "cursor"].includes(key)) {
				originUrl.searchParams.set(key, value);
			}
		});
		let response: Response;
		try {
			response = await fetch(originUrl);
		} catch (error) {
			return new Response(`Upstream error: ${error.message}`, { status: 502 });
		}

		// Fetch decompresses the body but doesn't remove the
		// content-encoding & content-length headers which would
		// break decoding in the browser.
		//
		// See https://github.com/whatwg/fetch/issues/1729
		const headers = new Headers(response.headers);
		headers.delete("content-encoding");
		headers.delete("content-length");
		// headers.delete("transfer-encoding");

		return new Response(response.body, {
			status: response.status,
			statusText: response.statusText,
			headers,
		});
	},
});
