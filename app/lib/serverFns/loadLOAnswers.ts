import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { sql } from "bun";
import { getSession } from "../utils";

interface EvalData {
	lo_id: number;
	lo_name: string;
	lo_description: string;
	eval_id: number;
	next_steps: string;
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
		const session = await getSession(getCookie("aitSession"));
		if (!session) throw new Error("No session found");
		const evalData: EvalData[] = await sql`
			SELECT lo.id lo_id, lo.name lo_name, e.id eval_id, e.next_steps
			FROM learning_objectives lo JOIN evaluations e on lo.id = e.lo_id
			WHERE lo.id = ${loId} and e.user_id = ${session.userId}
      ORDER BY e.id DESC LIMIT 1
		`;
		const evl = evalData[0];
		if (!evl)
			throw new Error(
				"loadLOAnswers: Learning objective or evaluation not found",
			);
		const qData: QuestionData[] = await sql`
			SELECT 
				q.id question_id, q.text question_text, q.type, q.options, q.correct_option,
				a.id answer_id, a.answer_text, a.selected_option, a.is_correct, a.score, a.feedback
			FROM evaluations e
			JOIN questions q ON e.id = q.eval_id
			JOIN answers a ON q.id = a.question_id
			WHERE e.id = ${evl.eval_id} and e.user_id = ${session.userId}
			ORDER BY q.id ASC
		`;
		if (!qData[0])
			throw new Error("loadLOQuestions: Learning objective not found");
		const lo = {
			id: evl.lo_id,
			name: evl.lo_name,
			nextSteps: JSON.parse(evl.next_steps ?? "[]") as string[],
		};
		const questions = qData.map((d) => ({
			id: d.question_id ?? -1,
			text: d.question_text,
			type: d.type,
			options: d.options,
			correctOption: d.correct_option,
			answerId: d.answer_id,
			answerText:
				d.type === "short_answer"
					? d.answer_text
					: (d.options?.[d.selected_option ?? 0] ?? ""),
			selectedOption: d.selected_option,
			isCorrect: d.is_correct,
			score: d.score,
			feedback: d.feedback,
		}));
		return { questions, lo };
	});

export default loadLOAnswers;
