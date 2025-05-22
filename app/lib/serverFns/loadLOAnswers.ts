import { createServerFn } from "@tanstack/react-start";
import z from "zod";
import { getLearningObjectiveAnswers } from "../shared/learningObjectives";

const loadLOAnswers = createServerFn({ method: "GET" })
	.validator(
		z.object({
			titleSlug: z.string(),
			chapterSlug: z.string(),
			loSlug: z.string(),
		}),
	)
	.handler(async ({ data: { titleSlug, chapterSlug, loSlug } }) =>
		getLearningObjectiveAnswers(titleSlug, chapterSlug, loSlug),
	);

export default loadLOAnswers;
