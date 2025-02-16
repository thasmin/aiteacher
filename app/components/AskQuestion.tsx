import React from "react";

interface LO {
	rowid: number;
	name: string;
}
interface Question {
	rowid: number;
	text: string;
}
export default function AskQuestion({
	lo,
	question,
}: { lo: LO; question: Question }) {
	const [answer, setAnswer] = React.useState("");

	const refreshQuestion = () => {
		fetch(`/openai-get-question?loId=${lo.rowid}&questionId=${question.rowid}`)
			.then((response) => response.json())
			.then((data: { result: "ok" | "error" }) => {
				if (data.result === "ok") location.reload();
			});
	};

	return (
		<div>
			<button
				type="button"
				className="border rounded p-1"
				onClick={refreshQuestion}
			>
				Refresh
			</button>
			<form
				method="POST"
				action="/answer-question"
				className="flex flex-col items-start gap-2"
			>
				<input type="hidden" name="questionId" value={question.rowid} />
				<p>Here's your question to learn about {lo.name}:</p>
				<label htmlFor="answer">{question.text}</label>
				<textarea
					className="rounded border"
					id="answer"
					name="answer"
					rows={6}
					cols={60}
					value={answer}
					onChange={(e) => setAnswer(e.target.value)}
				/>
				<button type="submit" className="rounded border p-1">
					Answer
				</button>
			</form>
		</div>
	);
}
