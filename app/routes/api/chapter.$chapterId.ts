import { json } from "@tanstack/react-start";
import { createAPIFileRoute } from "@tanstack/react-start/api";
import { z } from "zod";
import { handleApiGet } from "../../lib/apiHelpers";
import { getChapter } from "../../lib/shared/chapters";

export const APIRoute = createAPIFileRoute(
	"/api/chapter/$chapterId",
)({
	GET: async ({ params }) =>
		handleApiGet(
			"get chapter",
			params,
			z.object({ titleSlug: z.string(), chapterSlug: z.string() }),
			async ({ titleSlug, chapterSlug }) => {
				try {
					return json({ chapter: await getChapter(titleSlug, chapterSlug) });
				} catch (error) {
					return json({ error: "Chapter not found" }, { status: 404 });
				}
			},
		),
});
