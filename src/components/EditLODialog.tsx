import { useMutation } from "@tanstack/react-query";
import { createServerFn, useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import * as z from "zod/v4";
import { notifyBugsnag } from "../../postgres/utils";
import { getSession } from "../lib/auth";
import db from "../lib/db/db";

const addLOArgs = z.object({
	chapterId: z.number(),
	name: z.string(),
	description: z.string(),
});
const addLO = createServerFn({ method: "POST" })
	.inputValidator(addLOArgs)
	.handler(async ({ data: { chapterId, name, description } }) => {
		const user = await getSession();
		if (user?.role !== "admin") throw new Error("cannot add lo: not admin");
		const loCount = await db
			.selectFrom("learningObjectives")
			.where("chapterId", "=", chapterId)
			.select(({ fn }) => [fn.countAll().as("c")])
			.execute();
		await db
			.insertInto("learningObjectives")
			.values({
				chapterId,
				name,
				slug: name.replaceAll(" ", "-").toLowerCase(),
				description,
				deleted: false,
				num: (loCount[0]?.c as number) ?? 0,
				defaultLesson: "",
			})
			.returning("id")
			.execute();
	});

const editLOArgs = z.object({
	id: z.number(),
	name: z.string(),
	description: z.string(),
});
const editLO = createServerFn({ method: "POST" })
	.inputValidator(editLOArgs)
	.handler(async ({ data: { id, name, description } }) => {
		const user = await getSession();
		if (!user) throw new Error("Not logged in");
		if (user.role !== "admin") throw new Error("Not admin");
		await db
			.updateTable("learningObjectives")
			.set({ name, description })
			.where("id", "=", id)
			.execute();
	});

interface Props {
	onSave: () => void;
	onClose: () => void;
	lo?: {
		id?: number;
		chapterId?: number;
		name: string;
		description: string;
	} | null;
}
const EditLODialog: React.FC<Props> = ({ lo, onClose, onSave }) => {
	const [name, setName] = useState("");
	const [description, setDescription] = useState("");

	const [prevLO, setPrevLO] = useState(lo);
	if (prevLO !== lo) {
		setPrevLO(lo);
		setName(lo?.name ?? "");
		setDescription(lo?.description ?? "");
	}

	const addLOMutation = useMutation({
		mutationFn: useServerFn(addLO),
		onSuccess: onSave,
	});
	const editLOMutation = useMutation({
		mutationFn: useServerFn(editLO),
		onSuccess: onSave,
	});
	const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
		e.preventDefault();
		if (!lo) return;
		if (lo.chapterId && lo.id) {
			notifyBugsnag("Cannot add and edit learning objective");
			return;
		}
		if (lo.chapterId)
			addLOMutation.mutate({
				data: { chapterId: lo.chapterId, name, description },
			});
		if (lo.id)
			editLOMutation.mutate({ data: { id: lo.id, name, description } });
	};

	return (
		<dialog open={!!lo} onClose={onClose}>
			<div className="fixed inset-0 z-10 flex items-center justify-center bg-black/70">
				<form
					className="p-3 border rounded bg-white shadow flex flex-col gap-3"
					onSubmit={handleSubmit}
				>
					<div className="flex flex-col gap-1">
						<label htmlFor="name">Name</label>
						<textarea
							id="name"
							className="border rounded p-1 w-[300px]"
							value={name}
							onChange={(e) => setName(e.target.value)}
						/>
					</div>
					<div className="flex flex-col gap-1">
						<label htmlFor="description">Description</label>
						<textarea
							id="description"
							className="border rounded p-1 w-[300px]"
							value={description}
							onChange={(e) => setDescription(e.target.value)}
						/>
					</div>

					<div className="flex gap-2 justify-between">
						<button
							type="button"
							className="border rounded p-1"
							onClick={onClose}
						>
							Close
						</button>
						<button type="submit" className="border rounded p-1">
							Save
						</button>
					</div>
				</form>
			</div>
		</dialog>
	);
};

export default EditLODialog;
