import { json } from "@tanstack/react-start";
import { createAPIFileRoute } from "@tanstack/react-start/api";
import { z } from "zod";
import { handleApiGet } from "../../lib/apiHelpers";
import { getLearningObjective } from "../../lib/shared/learningObjectives";

export const APIRoute = createAPIFileRoute("/api/lo/$loId")({
	GET: async ({ params }) =>
		handleApiGet(
			"get learning objective",
			params,
			z.object({ loId: z.string().regex(/^\d+$/).transform(Number) }),
			async ({ loId }) => json({ lo: await getLearningObjective(loId) }),
		),
});
