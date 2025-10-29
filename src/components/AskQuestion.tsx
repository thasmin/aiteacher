interface Question {
	id: number;
	text: string;
	type: "short_answer" | "multiple_choice";
	options: string[] | null;
}

interface Props {
	index: number;
	question: Question;
	answer: string;
	onAnswer: (answer: string) => void;
}
export default function AskQuestion({
	index,
	question,
	answer,
	onAnswer,
}: Props) {
	return (
		<div className="min-w-full h-full overflow-scroll p-8">
			<div className="flex flex-col pb-6 gap-6 items-start">
				<h3 className="bg-black rounded-lg text-white font-semibold px-2.5 py-1.5 text-sm">
					QUESTION {index + 1}
				</h3>
				<div className="text-2xl font-semibold">{question.text}</div>
			</div>
			{question.type === "multiple_choice" && question.options ? (
				<div className="flex flex-col mt-2 gap-2">
					{question.options.map((option, optionIndex) => (
						<label
							key={optionIndex}
							className="flex items-center gap-4 bg-[#FAFAFA] border border-[#F7F7F7] px-6 py-2 rounded-full"
						>
							<input
								type="radio"
								data-testid={`question-${index}-option-${optionIndex}`}
								checked={answer === `${optionIndex}`}
								onChange={() => onAnswer(`${optionIndex}`)}
								className="h-6 w-6 shrink-0"
							/>
							<span className="font-semibold">{option}</span>
						</label>
					))}
				</div>
			) : (
				<div className="flex flex-col gap-2 mt-2">
					<label htmlFor="answer" className="font-medium block">
						{question.text}
					</label>
					<textarea
						className="rounded border"
						id="answer"
						name="answer"
						data-testid={`question-${index}-answer`}
						rows={6}
						cols={60}
						value={answer}
						onChange={(e) => onAnswer(e.target.value)}
						placeholder="Type your answer here..."
					/>
				</div>
			)}
		</div>
	);
}
