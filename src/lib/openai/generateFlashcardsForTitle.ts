import { notifyBugsnag } from "../../../postgres/utils";
import db from "../db/db";
import operations from "./operations";

export default async function generateFlashcardsForTitle(titleSlug: string) {
	const chapters = await db
		.selectFrom("chapters as c")
		.innerJoin("titles as t", "c.titleId", "t.id")
		.where("t.slug", "=", titleSlug)
		.where("c.id", "not in", (eb) =>
			eb
				.selectFrom("flashcards as f")
				.select("f.chapterId")
				.where("f.userId", "is", null),
		)
		.select(["c.id", "c.name", "c.description"])
		.execute();
	if (chapters.length === 0) {
		return { status: "no-chapters" as const };
	}

	const titleData = await db
		.selectFrom("titles as t")
		.innerJoin("chapters as c", "c.titleId", "t.id")
		.select(["t.name as titleName", "c.name as chapterName"])
		.where("t.slug", "=", titleSlug)
		.execute();
	if (titleData.length === 0) {
		notifyBugsnag("generateFlashcardsForTitle: No title found");
		return { status: "no-title" as const };
	}

	await db.transaction().execute(async (trx) => {
		await Promise.all(
			chapters.map(async (chapter) => {
				const parsed = await operations.parse.generalFlashcards({
					titleName: titleData[0].titleName,
					chapterList: titleData.map((t) => t.chapterName).join("\n"),
					chapterName: chapter.name,
					chapterDescription: chapter.description,
				});
				await Promise.all(
					parsed.flashcards.map((flashcard) =>
						trx
							.insertInto("flashcards")
							.values({
								chapterId: chapter.id,
								userId: null,
								front: flashcard.front,
								back: flashcard.back,
							})
							.execute(),
					),
				);
			}),
		);
	});

	return { status: "success" as const };
}
