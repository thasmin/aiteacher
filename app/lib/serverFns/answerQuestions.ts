import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { answerQuestions as answerQuestionsShared } from "../shared/questions";

export const answerQuestions = createServerFn({ method: "POST" })
	.validator(
		z.array(
			z.object({
				questionId: z.number(),
				answer: z.string().nonempty(),
			}),
		),
	)
	.handler(async ({ data: answers }) => answerQuestionsShared(answers));

export default answerQuestions;
