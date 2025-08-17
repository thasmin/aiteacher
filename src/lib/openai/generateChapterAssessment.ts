import { zodTextFormat } from "openai/helpers/zod";
import { z } from "zod";
import { notifyBugsnag } from "../../../postgres/utils";
import { getBoss } from "../../workers/pgBoss";
import db from "../db/db";
import { openai } from "./common";

export default async function createChapterAssessment(
	session: { userId: string },
	chapterId: number,
	answer: string,
) {
	const chapters = await db
		.selectFrom("chapters as c")
		.innerJoin("titles as t", "c.titleId", "t.id")
		.select([
			"c.num as chapterNum",
			"c.name as chapterName",
			"c.question",
			"c.titleId",
			"t.name as titleName",
		])
		.where("c.id", "=", chapterId)
		.execute();
	if (chapters.length === 0)
		throw new Error("createChapterAssessment: No chapter found");
	const chapter = chapters[0];
	const learningObjectives = await db
		.selectFrom("learningObjectives")
		.select(["id", "num", "name", "description"])
		.where("chapterId", "=", chapterId)
		.where("deleted", "=", false)
		.orderBy("num")
		.execute();
	const loDescriptions = learningObjectives
		.map(
			(lo) =>
				`Learning objective ${lo.num + 1} is called "${lo.name}" and can be described by "${lo.description}"`,
		)
		.join("\n");
	const result = await openai.responses.parse({
		model: "gpt-5-mini",
		input: `
A student is preparing for a certification test on ${chapter.titleName}.
They are studying a chapter titled ${chapter.chapterName}f.
To assess their understanding of this chapter, they are presented with the question: "${chapter.question}".
Their response is: ${answer}.
In this chapter, there are specific learning objectives that the student should work on.
${loDescriptions}
Please provide an score between 60 and 100 that reflects how well the student answered the question.
For each learning objective:
1. Evaluate the student's knowledge on a scale from 60 to 100, reflecting the student's understanding based on their answer. Once the student masters all learning objectives, they should be able to answer all final exam questions related to this chapter accurately.
2. Indicate whether the student already has a firm grasp of this learning objective and further studying will be ineffective compared to studying other learning objectives for this test.
		`,
		temperature: 0.7,
		text: {
			format: zodTextFormat(
				z.object({
					score: z.number().min(0).max(100),
					learningObjectives: z.array(
						z.object({
							name: z.string(),
							score: z.number().min(0).max(100),
							shouldNotStudy: z.boolean(),
						}),
					),
				}),
				"chapter_assessment",
			),
		},
	});

	const parsed = result.output_parsed;
	if (!parsed) {
		notifyBugsnag("createChapterAssessment: No response from OpenAI");
		throw new Error("createChapterAssessment: No response from OpenAI");
	}

	if (parsed.score === undefined || !parsed.learningObjectives) {
		notifyBugsnag("createChapterAssessment: Missing fields in response");
		throw new Error(
			"createChapterAssessment: Missing score or learningObjectives in response",
		);
	}
	await db.transaction().execute(async (trx) => {
		await trx
			.deleteFrom("chapterAssessments")
			.where("chapterId", "=", chapterId)
			.where("userId", "=", session.userId)
			.execute();
		await Promise.all(
			// add evaluations with score for each learning objective where llm says the user should not study
			parsed.learningObjectives
				.filter((lo) => lo.shouldNotStudy)
				.map((lo) => ({
					...lo,
					loId: learningObjectives.find((l) => l.name === lo.name)?.id,
				}))
				// TODO: Handle the unlikely case where the lo is not found
				.filter((lo) => !!lo.loId)
				.map((lo) =>
					trx
						.insertInto("evaluations")
						.values({
							loId: lo.loId ?? 0,
							userId: session.userId,
							// make sure assessment is more recent activity
							gradedAt: new Date(Date.now() - 1000 * 60),
							score: lo.score,
						})
						.execute(),
				),
		);
		await trx
			.insertInto("chapterAssessments")
			.values({
				chapterId,
				userId: session.userId,
				answer,
				score: parsed.score,
			})
			.execute();
	});

	// create lesson and questions in background for each learning objective that the LLM says the user should study
	// TODO: only create for the next suggested learning objective
	const boss = await getBoss();
	for (const lo of learningObjectives.filter(
		(lo) =>
			parsed.learningObjectives.find((l) => l.name === lo.name)
				?.shouldNotStudy === false,
	)) {
		await boss.send({
			name: "llm-queue",
			data: {
				query: "lessons",
				loId: lo.id,
				userId: session.userId,
				timestamp: Date.now(),
			},
		});
	}
}
