import { json } from "@tanstack/react-start";
import { createAPIFileRoute } from "@tanstack/react-start/api";
import { handleApiGet, idSchema } from "../../lib/apiHelpers";
import { getLearningObjective } from "../../lib/shared/learningObjectives";

export const APIRoute = createAPIFileRoute("/api/lo/$loId")({
	GET: async ({ params }) =>
		handleApiGet(
			"get learning objective",
			params,
			idSchema("loId"),
			async ({ loId }) => json({ lo: await getLearningObjective(loId) }),
		),
});
