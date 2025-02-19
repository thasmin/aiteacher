import { Link } from "@tanstack/react-router";
import { scoreToGrade } from "../lib/clientUtils";

interface Answer {
	answerId: number;
	text: string;
	score: number;
	feedback: string;
	nextSteps: string[];
}
export default function AnswerQuestion({ answer }: { answer: Answer }) {
	const handleRefresh = () => {
		fetch(
			`/openai-get-feedback?answerId=${encodeURIComponent(answer.answerId)}`,
		)
			.then((response) => response.json())
			.then((data: { result: "ok" | "error" }) => {
				if (data.result === "ok") location.reload();
			});
	};

	return (
		<div className="flex flex-col gap-4 items-start">
			<button
				type="button"
				className="border rounded p-1"
				onClick={handleRefresh}
			>
				Refresh
			</button>
			<table className="border rounded flex flex-col">
				<tbody>
					<tr>
						<th className="p-2">Your Answer</th>
						<td className="border-l">
							<div className="p-2 prose">{answer.text}</div>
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
					<tr>
						<th colSpan={2} className="mt-2 p-2 border-t">
							Next Steps
						</th>
					</tr>
					<tr>
						<td className="p-2 text-center">
							<Link
								to="/flashcards"
								search={{ answerId: answer.answerId }}
								className="border rounded p-1"
							>
								View
							</Link>
						</td>
						<td className="p-2">Flashcards</td>
					</tr>
					{answer.nextSteps.map((step, index) => (
						<tr key={index} className={index % 2 === 0 ? "bg-blue-100" : ""}>
							<td className="text-center p-2">
								<Link
									to="/lesson"
									search={{ answerId: answer.answerId, step: index }}
									className="border rounded p-1"
								>
									Learn
								</Link>
							</td>
							<td>
								<div className="p-2 prose max-w-3xl">{step}</div>
							</td>
						</tr>
					))}
				</tbody>
			</table>
		</div>
	);
}
