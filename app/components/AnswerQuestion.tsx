import { scoreToGrade } from "../lib/clientUtils";

interface Answer {
	type: "short_answer" | "multiple_choice";
	questionText: string;
	answerText: string;
	score: number;
	feedback: string;
}
export default function AnswerQuestion({ answer }: { answer: Answer }) {
	return (
		<div
			className={`flex flex-col gap-4 items-start ${answer.type === "short_answer" ? "w-[600px]" : "w-[300px]"}`}
		>
			<table className="border rounded flex flex-col">
				<tbody>
					<tr>
						<th className="p-2">Question</th>
						<td className="border-l p-2">{answer.questionText}</td>
					</tr>
					<tr className="border-t">
						<th className="p-2">Your Answer</th>
						<td className="border-l">
							<div className="p-2 prose">{answer.answerText}</div>
						</td>
					</tr>
					<tr className="border-t">
						<td>
							<div className="flex flex-col items-center p-4">
								<div className="text-lg">{answer.score}</div>
								<div className="text-xl">{scoreToGrade(answer.score)}</div>
							</div>
						</td>
						<td className="border-l">
							<div className="p-2 prose max-w-3xl">{answer.feedback}</div>
						</td>
					</tr>
				</tbody>
			</table>
		</div>
	);
}
