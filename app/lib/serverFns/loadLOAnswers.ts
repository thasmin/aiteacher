import { createServerFn } from "@tanstack/react-start";
import { getSession } from "../auth";
import db from "../db/db";

interface EvalData {
	lo_id: number;
	lo_name: string;
	lo_description: string;
	eval_id: number;
	lesson: string;
}

interface QuestionData {
	question_id: number | null;
	question_text: string;
	type: "short_answer" | "multiple_choice";
	options: string[] | null;
	correct_option: number | null;
	answer_id: number;
	answer_text: string;
	selected_option: number;
	is_correct: boolean;
	score: number;
	feedback: string;
}

const loadLOAnswers = createServerFn({ method: "GET" })
	.validator((data: { loId: number }) => data.loId)
	.handler(async ({ data: loId }) => {
		const session = await getSession();
		if (!session) throw new Error("No session found");
		const evl = await db
			.selectFrom("learningObjectives as lo")
			.innerJoin("evaluations as e", "lo.id", "e.loId")
			.select([
				"lo.id as loId",
				"lo.name as loName",
				"e.id as evalId",
				"e.lesson",
			])
			.where("lo.id", "=", loId)
			.where("e.userId", "=", session.userId)
			.orderBy("e.id", "desc")
			.limit(1)
			.executeTakeFirstOrThrow();
		const qData = await db
			.selectFrom("evaluations as e")
			.innerJoin("questions as q", "e.id", "q.evalId")
			.innerJoin("answers as a", "q.id", "a.questionId")
			.select([
				"q.id as questionId",
				"q.text as questionText",
				"q.type",
				"q.options",
				"q.correctOption",
				"a.id as answerId",
				"a.answerText",
				"a.selectedOption",
				"a.isCorrect",
				"a.score",
				"a.feedback",
			])
			.where("e.id", "=", evl.evalId)
			.where("e.userId", "=", session.userId)
			.orderBy("q.id", "asc")
			.execute();
		const lo = {
			id: evl.loId,
			name: evl.loName,
			lesson: evl.lesson,
		};
		const questions = qData.map((d) => ({
			id: d.questionId ?? -1,
			text: d.questionText,
			type: d.type,
			options: d.options,
			correctOption: d.correctOption,
			answerId: d.answerId,
			answerText:
				d.type === "short_answer"
					? d.answerText
					: (d.options?.[d.selectedOption ?? 0] ?? ""),
			selectedOption: d.selectedOption,
			isCorrect: d.isCorrect,
			score: d.score,
			feedback: d.feedback,
		}));
		return { questions, lo };
	});

export default loadLOAnswers;
