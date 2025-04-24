import { createServerFn } from "@tanstack/react-start";
import { getLearningObjectiveAnswers } from "../shared/learningObjectives";

const loadLOAnswers = createServerFn({ method: "GET" })
	.validator((data: { loId: number }) => data.loId)
	.handler(async ({ data: loId }) => getLearningObjectiveAnswers(loId));

export default loadLOAnswers;
