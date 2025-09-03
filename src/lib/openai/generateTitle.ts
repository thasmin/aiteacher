import { redirect } from "@tanstack/react-router";
import { getSession } from "../auth";
import operations from "./operations";

export default async function generateTitle(titleName: string) {
	const session = await getSession();
	if (session?.role !== "admin") throw redirect({ to: "/" });
	if (titleName.trim().length === 0)
		throw new Error("generateTitle: Title name cannot be empty");

	return await operations.parse.title({
		titleName,
	});
}
