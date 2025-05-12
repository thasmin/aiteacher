import { getSession } from "../auth";
import db from "../db/db";
import { latitude } from "./common";

interface Response {
	learningObjectives: {
		name: string;
		description: string;
	}[];
}

export default async function generateLOs(chapterId: number) {
	const session = await getSession();
	if (session?.role !== "admin") throw new Error("cannot get los: not admin");

	const chapters = await db
		.selectFrom("chapters as c")
		.innerJoin("titles as t", "c.titleId", "t.id")
		.leftJoin("learningObjectives as lo", "lo.chapterId", "c.id")
		.select([
			"t.id as titleId",
			"t.name as titleName",
			"c.num",
			"c.name as chapterName",
			"lo.id as loId",
			"lo.name as loName",
			"lo.description as loDescription",
		])
		.where("c.id", "=", chapterId)
		.execute();
	if (chapters.length === 0) {
		console.error("No chapter found");
		return null;
	}

	const { titleName, chapterName } = chapters[0];
	const result = await latitude.prompts.run("generate-los", {
		parameters: { titleName, chapterName },
	});
	const parsed =
		result?.response.streamType === "object"
			? (result.response.object as Response)
			: null;
	if (!parsed) throw new Error("generateLOs: No response from Latitude");

	const ret: number[] = await db.transaction().execute(async (trx) => {
		await trx
			.updateTable("learningObjectives")
			.set({ deleted: true })
			.where("chapterId", "=", chapterId)
			.execute();
		const insertResults: number[] = [];
		for (let i = 0; i < parsed.learningObjectives.length; i++) {
			const lo = parsed.learningObjectives[i];
			const result = await trx
				.insertInto("learningObjectives")
				.values({
					chapterId,
					name: lo.name.endsWith(".")
						? lo.name.substring(0, lo.name.length - 1)
						: lo.name,
					description: lo.description,
					num: i,
				})
				.returning("id")
				.executeTakeFirstOrThrow();

			insertResults.push(result.id);
		}
		return insertResults;
	});
	return parsed.learningObjectives.map((lo, index) => ({
		loId: ret[index] ?? -1,
		loName: lo.name,
		loDescription: lo.description,
	}));
}
