import { json } from "@tanstack/react-start";
import { createAPIFileRoute } from "@tanstack/react-start/api";
import { z } from "zod";
import { handleApiGet } from "../../lib/apiHelpers";
import { getLearningObjectiveAnswers } from "../../lib/shared/learningObjectives";

export const APIRoute = createAPIFileRoute("/api/lo/$loId/answers")({
	GET: async ({ params }) =>
		handleApiGet(
			"get LO answers",
			params,
			z.object({
				loId: z.string().regex(/^\d+$/).transform(Number),
			}),
			async ({ loId }) =>
				json({ answers: await getLearningObjectiveAnswers(loId) }),
		),
});
