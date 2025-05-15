import { json } from "@tanstack/react-start";
import { createAPIFileRoute } from "@tanstack/react-start/api";
import { z } from "zod";
import { handleApiGet } from "../../lib/apiHelpers";
import { getTitleAssessments } from "../../lib/shared/titles";

export const APIRoute = createAPIFileRoute("/api/title/$titleId/assessments")(
	{
		GET: ({ params }) =>
			handleApiGet(
				"get chapters by title",
				params,
				z.object({ titleSlug: z.string() }),
				async ({ titleSlug }) =>
					json({ chapters: await getTitleAssessments(titleSlug) }),
			),
	},
);
