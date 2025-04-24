import { json } from "@tanstack/react-start";
import { getSession } from "../auth";
import db from "../db/db";

export async function updateUserRole(
	userId: string,
	role: "student" | "admin",
) {
	const currentUser = await getSession();
	if (!currentUser || currentUser.role !== "admin")
		throw json({ message: "Unauthorized" }, { status: 403 });
	await db
		.updateTable("users")
		.set({ role })
		.where("id", "=", userId)
		.execute();
	return { success: true };
}
