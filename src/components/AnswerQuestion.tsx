import React, { Fragment } from "react";
import DOMPurify from "dompurify";
import { marked } from "marked";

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

const initialReviews = [
  "Microeconomics and macroeconomics are two fundamental branches of economics that serve different purposes and focus on different scales of economic activity. Understanding the distinctions between these two fields is crucial for anyone studying economics because they provide varying perspectives on how economies function.\n\n**Microeconomics** deals with individual agents and the choices they make. This includes consumers, households, and businesses. The core idea is to examine how these entities allocate their resources to maximize satisfaction or profit. For example, microeconomics explores topics such as:\n\n- **Consumer Behavior**: How individuals decide to spend their money based on preferences and budget constraints. It looks at why someone may prefer organic food over processed food or how they respond to changes in prices.\n- **Market Structures**: This includes different types of markets like perfect competition, monopoly, and oligopoly. Each structure has distinct characteristics that influence pricing, output levels, and the competitive behavior of firms.\n- **Pricing Mechanisms**: Microeconomics examines how prices are determined in the marketplace and how they affect supply and demand. This could involve analyzing how a price drop on a popular product might increase its quantity sold.\n\nOn the other hand, **Macroeconomics** focuses on the economy as a whole or its large sectors. It looks at aggregate outcomes rather than individual behaviors. For instance, macroeconomics investigates:\n\n- **National Economic Indicators**: Such as Gross Domestic Product (GDP), unemployment rates, and inflation. These indicators help gauge the overall health of an economy.\n- **Government Fiscal Policies**: How government spending and tax policies influence economic growth and stability. Macroeconomic analysis might assess how a stimulus package can affect national unemployment levels.\n- **Monetary Policy**: How central banks, like the Federal Reserve, manage the money supply and interest rates to target inflation and support economic growth.\n\nBoth microeconomics and macroeconomics are essential to a complete understanding of economic analysis. Microeconomics provides insight into the decision-making processes at the individual or firm level, while macroeconomics gives a broader context that encompasses policy implications and the behavior of the overall economy. By differentiating these two fields, we can better analyze economic phenomena and understand the complexities of making informed decisions in both personal and policy contexts.",
  "",
  "",
]

export default function AnswerQuestion() {
  const [feedback, setFeedback] = React.useState<Feedback>(initialFeedback);
  const [reviews, setReviews] = React.useState<string[]>(initialReviews);

  const refreshFeedback = () => {
    fetch("/openai-get-feedback")
      .then((response) => response.json())
      .then((data: { feedback: { score: number; feedback: string; nextSteps: string[] } }) => {
        console.log(data);
        setFeedback(data.feedback);
      });
  }

  const handleLearn = (index: number) => {
    fetch(`/openai-learn-from-feedback?feedback=${encodeURIComponent(feedback.nextSteps[index])}`)
      .then((response) => response.json())
      .then((data: { lesson: string }) => {
        console.log(data);
        setReviews((r) => {
          const ret = [...r];
          ret.splice(index, 1, data.lesson);
          return ret;
        });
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
            <Fragment key={index}>
              <tr className={index % 2 === 0 ? "bg-blue-100" : ""}>
                <td>{index + 1}</td>
                <td>{step}</td>
                <td>
                  <button
                    type="button"
                    // disabled={!!reviews[index]}
                    className="border rounded p-1"
                    onClick={() => handleLearn(index)}>
                    Review
                  </button>
                </td>
              </tr>
              {reviews[index] && (
                <tr className={`border-t ${index % 2 === 0 ? "bg-blue-100" : ""}`}>
                  <td />
                  <td
                    className="prose"
                    dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(marked(reviews[index]) as string) }}
                  />
                  <td />
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  )
};