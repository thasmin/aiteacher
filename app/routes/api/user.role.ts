import { json } from "@tanstack/react-start";
import { createAPIFileRoute } from "@tanstack/react-start/api";
import { z } from "zod";
import { handleApiPost } from "../../lib/apiHelpers";
import { updateUserRole } from "../../lib/shared/users";

export const APIRoute = createAPIFileRoute("/api/user/role")({
	POST: async ({ request }) =>
		handleApiPost(
			"updating user role",
			request,
			z.object({
				userId: z.string(),
				role: z.enum(["student", "admin"]),
			}),
			async ({ userId, role }) => json(await updateUserRole(userId, role)),
		),
});
