import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import React from "react";
import { answerQuestion } from "../lib/serverFns";
import { askQuestionQueryOptions } from "../routes/ask-question";

interface LO {
	id: number;
	name: string;
}
interface Question {
	id: number;
	text: string;
	type: "short_answer" | "multiple_choice";
	options: string[] | null;
	correctOption: number | null;
}
export default function AskQuestion({
	lo,
	question,
}: { lo: LO; question: Question }) {
	const [answer, setAnswer] = React.useState("");
	const [selectedOption, setSelectedOption] = React.useState<
		number | undefined
	>();
	const answerQuestionFn = useServerFn(answerQuestion);

	const refreshQuestion = () => {
		fetch(`/openai-get-question?loId=${lo.id}&questionId=${question.id}`)
			.then((response) => response.json())
			.then((data: { result: "ok" | "error" }) => {
				queryClient.invalidateQueries({
					queryKey: askQuestionQueryOptions(lo.id).queryKey,
				});
			});
	};

	const queryClient = useQueryClient();
	const handleSubmit = async (formData: FormData) => {
		let answer = formData.get("answer")?.toString() ?? "";
		if (
			question.type === "multiple_choice" &&
			selectedOption !== undefined &&
			question.options
		) {
			const selectedOptionText = question.options[selectedOption];
			answer = `Option ${selectedOption + 1}: ${selectedOptionText}`;
		}
		await answerQuestionFn({
			data: {
				answer,
				selectedOption: selectedOption,
				questionId: question.id,
				questionType: question.type,
			},
		});
		queryClient.invalidateQueries({
			queryKey: askQuestionQueryOptions(lo.id).queryKey,
		});
		location.reload();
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
			<form action={handleSubmit} className="flex flex-col items-start gap-2">
				<input type="hidden" name="questionId" value={question.id} />
				<input type="hidden" name="questionType" value={question.type} />
				{question.correctOption !== null && (
					<input
						type="hidden"
						name="correctOption"
						value={question.correctOption.toString()}
					/>
				)}
				<p>Here's your question to learn about {lo.name}:</p>
				<label htmlFor="answer" className="font-medium">
					{question.text}
				</label>

				{question.type === "multiple_choice" && question.options ? (
					<div className="flex flex-col gap-2 mt-2">
						{question.options.map((option, index) => (
							<label
								key={index}
								className="flex items-center gap-2 cursor-pointer p-2 rounded hover:bg-gray-100"
							>
								<input
									type="radio"
									name="optionRadio"
									value={index}
									checked={selectedOption === index}
									onChange={() => setSelectedOption(index)}
									className="h-4 w-4"
								/>
								<span>{option}</span>
							</label>
						))}
					</div>
				) : (
					<textarea
						className="rounded border"
						id="answer"
						name="answer"
						rows={6}
						cols={60}
						value={answer}
						onChange={(e) => setAnswer(e.target.value)}
						placeholder="Type your answer here..."
					/>
				)}

				<button
					type="submit"
					className="rounded border bg-blue-500 text-white py-1 px-3 mt-2 hover:bg-blue-600"
				>
					Answer
				</button>
			</form>
		</div>
	);
}
