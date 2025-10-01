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
			<div className="flex flex-col pb-6 gap-6 border-b border-[#F1F0EC]">
				<h3 className="text-3xl font-semibold">Question {index + 1}</h3>
				<div className="text-2xl">{question.text}</div>
			</div>
			{question.type === "multiple_choice" && question.options ? (
				<div className="flex flex-col mt-2">
					{question.options.map((option, index) => (
						<label
							key={index}
							className="flex items-center gap-4 py-4 border-b border-[#EAEAEA] last:border-0"
						>
							<input
								type="radio"
								checked={answer === `${index}`}
								onChange={() => onAnswer(`${index}`)}
								className="h-6 w-6"
							/>
							<span className="font-bold">{option}</span>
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
