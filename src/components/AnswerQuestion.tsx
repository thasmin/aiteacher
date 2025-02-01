import React from "react";

const scoreToGrade = (score: number) => {
  if (score >= 90) return "A";
  if (score >= 80) return "B";
  if (score >= 70) return "C";
  if (score >= 60) return "D";
  return "F";
}

interface Feedback {
  score: number;
  feedback: string;
  nextSteps: string[];
}

const initialFeedback = {
  "score": 85,
  "feedback": "Your answer covers the basic distinctions between microeconomics and macroeconomics accurately. You correctly identified microeconomics as focused on individual decision-making, and you gave solid examples like grocery shopping and vacation choices. You also recognized macroeconomics as concerning the broader economy and even brought in central bank interest rate decisions, which is an excellent example. To enhance your response, consider including more examples for both categories, such as market demand and supply for microeconomics and unemployment rates or GDP for macroeconomics. Also, discussing the interconnections between the two fields could provide a more comprehensive understanding.",
  "nextSteps": [
    "Review additional examples of microeconomic topics, such as consumer behavior, market structures, and pricing.",
    "Explore macroeconomic concepts like inflation, national income, and economic growth to provide a broader context.",
    "Study the relationship between microeconomics and macroeconomics to see how they influence each other."
  ]
}

export default function AnswerQuestion() {
  const [feedback, setFeedback] = React.useState<Feedback>(initialFeedback);

  const refreshFeedback = () => {
    fetch("/openai-get-feedback")
      .then((response) => response.json())
      .then((data: { feedback: { score: number; feedback: string; nextSteps: string[] } }) => {
        console.log(data);
        setFeedback(data.feedback);
      });
  }

  return (
    <div className="flex flex-col gap-4 items-start">
      <button type="button" className="border rounded p-1" onClick={refreshFeedback}>
        Refresh
      </button>
      <div className="flex gap-2 border rounded items-center">
        <div className="flex flex-col items-center p-4">
          <div className="text-xl">{scoreToGrade(feedback.score)}</div>
          <div>{feedback.score}</div>
        </div>
        <div className="border-l p-2 prose max-w-3xl">{feedback.feedback}</div>
      </div>

      <table className="border [&_td]:p-1 [&_th]:p-1">
        <thead>
          <tr>
            <th colSpan={3}>Next Steps</th>
          </tr>
        </thead>
        <tbody>
          {feedback.nextSteps.map((step, index) => (
            <tr key={index} className={index % 2 === 0 ? "bg-blue-100" : ""}>
              <td>{index + 1}</td>
              <td>{step}</td>
              <td><button type="button" className="border rounded p-1">Review</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
};