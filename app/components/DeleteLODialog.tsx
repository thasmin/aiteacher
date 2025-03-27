import { useMutation } from "@tanstack/react-query";
import { createServerFn, useServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { sql } from "bun";
import { z } from "zod";
import { getUser } from "../lib/utils";

const deleteLO = createServerFn({ method: "POST" })
	.validator(z.object({ id: z.number() }))
	.handler(async ({ data: { id } }) => {
		const user = await getUser(getCookie("aitSession"));
		if (user?.role !== "admin") throw new Error("cannot delete lo: not admin");
		await sql`UPDATE learning_objectives SET deleted = true WHERE id = ${id}`;
	});

const DeleteLODialog = ({
	lo,
	onClose,
	onDelete,
}: {
	lo?: { id: number; name: string };
	onClose: () => void;
	onDelete: () => void;
}) => {
	const deleteLOMutation = useMutation({
		mutationFn: useServerFn(deleteLO),
		onSuccess: onDelete,
	});

	if (!lo) return null;
	return (
		<dialog open={true} onClose={onClose}>
			<div className="fixed inset-0 z-10 flex items-center justify-center bg-black/70">
				<div className="flex flex-col gap-4 p-4 bg-white rounded shadow">
					<div>Are you sure you want to delete {lo.name}?</div>
					<div className="flex gap-2 mt-4 justify-between">
						<button
							type="button"
							className="border rounded p-1"
							onClick={onClose}
						>
							Cancel
						</button>
						<button
							type="button"
							className="border rounded p-1 bg-red-700 text-white"
							onClick={() => {
								deleteLOMutation.mutate({ data: { id: lo.id } });
							}}
						>
							Yes, delete
						</button>
					</div>
				</div>
			</div>
		</dialog>
	);
};

export default DeleteLODialog;
