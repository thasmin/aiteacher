import { json } from "@tanstack/react-start";
import { createAPIFileRoute } from "@tanstack/react-start/api";
import { handleApiGet, idSchema } from "../../lib/apiHelpers";
import { getFlashcards } from "../../lib/shared/flashcards";

export const APIRoute = createAPIFileRoute("/api/answer/$answerId/flashcards")({
	GET: async ({ params }) =>
		handleApiGet(
			"get flashcards for answer",
			params,
			idSchema("answerId"),
			async ({ answerId }) => json({ chapter: await getFlashcards(answerId) }),
		),
});
