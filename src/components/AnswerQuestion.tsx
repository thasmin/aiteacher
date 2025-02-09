import React, { Fragment } from "react";
import DOMPurify from "dompurify";
import { marked } from "marked";
import type { Answer } from "../types";

const scoreToGrade = (score: number) => {
  if (score >= 90) return "A";
  if (score >= 80) return "B";
  if (score >= 70) return "C";
  if (score >= 60) return "D";
  return "F";
}

export default function AnswerQuestion({ answer }: { answer: Answer }) {
  const [reviews, setReviews] = React.useState<string[]>(new Array(answer.nextSteps.length).fill(""));

  const handleLearn = (index: number) => {
    fetch(`/openai-learn-from-feedback?feedback=${encodeURIComponent(answer.nextSteps[index])}`)
      .then((response) => response.json())
      .then((data: { lesson: string }) => {
        setReviews((r) => {
          const ret = [...r];
          ret.splice(index, 1, data.lesson);
          return ret;
        });
      });
  }

  return (
    <div className="flex flex-col gap-4 items-start">
      <table className="border rounded flex flex-col">
        <tbody>
          <tr>
            <th className="p-2">Your Answer</th>
            <td><div className="p-2 prose border-l">{answer.text}</div></td>
          </tr>
          <tr className="border-t">
            <td>
              <div className="flex flex-col items-center p-4">
                <div className="text-lg">{answer.score}</div>
                <div className="text-xl">{scoreToGrade(answer.score)}</div>
              </div>
            </td>
            <td className="border-l p-2 prose max-w-3xl">{answer.feedback}</td>
          </tr>
          <tr>
            <th colSpan={2} className="mt-2 p-2 border-t">Next Steps</th>
          </tr>
          {answer.nextSteps.map((step, index) => (
            <Fragment key={index}>
              <tr className={index % 2 === 0 ? "bg-blue-100" : ""}>
                <td className="text-right p-2">{index + 1}.</td>
                <td>{step}</td>
              </tr>
              {reviews[index] && (
                <tr className={`border-t ${index % 2 === 0 ? "bg-blue-100" : ""}`}>
                  <td />
                  <td
                    className="prose"
                    dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(marked(reviews[index]) as string) }}
                  />
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  )
};