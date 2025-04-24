import { json } from "@tanstack/react-start";
import { createAPIFileRoute } from "@tanstack/react-start/api";
import { z } from "zod";
import { handleApiGet } from "../../lib/apiHelpers";
import { getChapter } from "../../lib/shared/chapters";

export const APIRoute = createAPIFileRoute("/api/chapter/$chapterId")({
	GET: async ({ params }) =>
		handleApiGet(
			"get chapter",
			params,
			z.object({ chapterId: z.string().regex(/^\d+$/).transform(Number) }),
			async ({ chapterId }) => {
				try {
					return json({ chapter: await getChapter(chapterId) });
				} catch (error) {
					return json({ error: "Chapter not found" }, { status: 404 });
				}
			},
		),
});
