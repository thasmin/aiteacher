import { json } from "@tanstack/react-start";
import { createAPIFileRoute } from "@tanstack/react-start/api";
import { handleApiGet, idSchema } from "../../lib/apiHelpers";
import { getTitleAssessments } from "../../lib/shared/titles";

export const APIRoute = createAPIFileRoute("/api/title/$titleId/assessments")({
	GET: ({ params }) =>
		handleApiGet(
			"get chapters by title",
			params,
			idSchema("titleId"),
			async ({ titleId }) =>
				json({ chapters: await getTitleAssessments(titleId) }),
		),
});
