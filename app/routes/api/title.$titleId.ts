import { json } from "@tanstack/react-start";
import { createAPIFileRoute } from "@tanstack/react-start/api";
import { handleApiGet, idSchema } from "../../lib/apiHelpers";
import { getTitle } from "../../lib/shared/titles";

export const APIRoute = createAPIFileRoute("/api/title/$titleId")({
	GET: async ({ params }) =>
		handleApiGet(
			"get title",
			params,
			idSchema("titleId"),
			async ({ titleId }) => json({ title: await getTitle(titleId) }),
		),
});
