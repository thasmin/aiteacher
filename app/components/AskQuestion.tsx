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

interface Props {
	question: Question;
	answer: string;
	onAnswer: (answer: string) => void;
}
export default function AskQuestion({ question, answer, onAnswer }: Props) {
	return (
		<div>
			<hr className="my-3" />
			{question.correctOption !== null && (
				<input
					type="hidden"
					name="correctOption"
					value={question.correctOption.toString()}
				/>
			)}

			{question.type === "multiple_choice" && question.options ? (
				<div className="flex flex-col gap-2 mt-2">
					<div className="font-medium">{question.text}</div>
					{question.options.map((option, index) => (
						<label
							key={index}
							className="flex items-center gap-2 cursor-pointer p-2 rounded hover:bg-gray-100"
						>
							<input
								type="radio"
								checked={answer === `${index}`}
								onChange={() => onAnswer(`${index}`)}
								className="h-4 w-4"
							/>
							<span>{option}</span>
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
