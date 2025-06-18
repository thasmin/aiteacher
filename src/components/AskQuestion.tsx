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
		<div className="min-w-full h-full overflow-scroll">
			<h2 className="text-xl font-bold px-10 md:px-20 py-4 border-b border-[#F1F0EC]">
				Take a practice test
			</h2>
			<div className="flex flex-col gap-6 px-10 md:px-20 py-6 border-b border-[#F1F0EC]">
				<h3 className="text-3xl font-semibold">Question {index + 1}</h3>
				<div className="text-2xl">{question.text}</div>
			</div>
			<div className="px-10 md:px-20 py-6">
				{question.correctOption !== null && (
					<input
						type="hidden"
						name="correctOption"
						value={question.correctOption.toString()}
					/>
				)}
				{question.type === "multiple_choice" && question.options ? (
					<div className="flex flex-col gap-2 mt-2">
						{question.options.map((option, index) => (
							<label
								key={index}
								className="flex items-center gap-2 p-2 rounded-lg bg-[#F9F9F9]"
							>
								<input
									type="radio"
									checked={answer === `${index}`}
									onChange={() => onAnswer(`${index}`)}
									className="h-4 w-4"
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
		</div>
	);
}
