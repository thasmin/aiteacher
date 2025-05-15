import { json } from "@tanstack/react-start";
import { createAPIFileRoute } from "@tanstack/react-start/api";
import { z } from "zod";
import { handleApiGet } from "../../lib/apiHelpers";
import { getTitle } from "../../lib/shared/titles";

export const APIRoute = createAPIFileRoute("/api/title/$titleId")({
	GET: async ({ params }) =>
		handleApiGet(
			"get title",
			params,
			z.object({ titleSlug: z.string() }),
			async ({ titleSlug }) => json({ title: await getTitle(titleSlug) }),
		),
});
