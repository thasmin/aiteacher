import { json } from "@tanstack/react-start";
import { createAPIFileRoute } from "@tanstack/react-start/api";
import { z } from "zod";
import { handleApiGet } from "../../lib/apiHelpers";
import { getAllTitles } from "../../lib/shared/titles";

export const APIRoute = createAPIFileRoute("/api/titles")({
	GET: async () =>
		handleApiGet("get titles", {}, z.object({}), async () =>
			json({ titles: await getAllTitles() }),
		),
});
