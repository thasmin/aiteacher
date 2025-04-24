import { json } from "@tanstack/react-start";
import { createAPIFileRoute } from "@tanstack/react-start/api";
import { z } from "zod";
import { handleApiPost } from "../../lib/apiHelpers";
import { answerQuestions } from "../../lib/shared/questions";

const answerQuestionSchema = z.array(
	z.object({
		questionId: z.number(),
		answer: z.string().nonempty(),
	}),
);

export const APIRoute = createAPIFileRoute("/api/questions/answer")({
	POST: async ({ request }) =>
		handleApiPost(
			"answer questions",
			request,
			answerQuestionSchema,
			async (answers) => json(await answerQuestions(answers)),
		),
});
