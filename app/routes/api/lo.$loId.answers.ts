import { json } from "@tanstack/react-start";
import { createAPIFileRoute } from "@tanstack/react-start/api";
import { handleApiGet, idSchema } from "../../lib/apiHelpers";
import { getLearningObjectiveAnswers } from "../../lib/shared/learningObjectives";

export const APIRoute = createAPIFileRoute("/api/lo/$loId/answers")({
	GET: async ({ params }) =>
		handleApiGet("get LO answers", params, idSchema("loId"), async ({ loId }) =>
			json({ answers: await getLearningObjectiveAnswers(loId) }),
		),
});
