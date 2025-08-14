import { notifyBugsnag } from "../../../postgres/utils";
import { getBoss } from "../../workers/pgBoss";
import db from "../db/db";
import { openai } from "./common";

interface LLMResponse {
	score: number;
	learningObjectives: {
		name: string;
		score: number;
		shouldNotStudy: boolean;
	}[];
}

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
	const result = await openai.chat.completions.create({
		model: "gpt-4o-mini",
		messages: [
			{
				role: "system",
				content: `You are assessing a student's knowledge of a chapter. You must respond with valid JSON in this exact format:
				{"score": <number between 0-100>, "learningObjectives": [{"name": "<exact LO name>", "score": <0-100>, "shouldNotStudy": <true/false>}]}
				
				Title: ${chapter.titleName}
				Chapter: ${chapter.chapterName}
				Assessment Question: ${chapter.question}
				Student's Answer: ${answer}
				
				Learning Objectives:
				${learningObjectives
					.map(
						(lo) =>
							`Learning objective ${lo.num + 1} is called "${lo.name}" and can be described by "${lo.description}"`,
					)
					.join("\n")}
				
				Based on the student's answer, provide an overall score and evaluate each learning objective. Set shouldNotStudy to true if the student already demonstrates mastery (score >= 90) of that objective.`,
			},
		],
		temperature: 0.7,
		response_format: { type: "json_object" },
	});

	const content = result.choices[0]?.message?.content;
	if (!content) {
		notifyBugsnag("createChapterAssessment: No response from OpenAI");
		throw new Error("createChapterAssessment: No response from OpenAI");
	}

	let parsed: LLMResponse;
	try {
		parsed = JSON.parse(content) as LLMResponse;
	} catch (error) {
		notifyBugsnag("createChapterAssessment: Invalid JSON response", error);
		throw new Error(
			"createChapterAssessment: Invalid JSON response from OpenAI",
		);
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
