import React from "react";

const initialQuestion = {
  text: "Can you explain the main differences between microeconomics and macroeconomics and provide examples of topics that fall under each category?"
}

export default function AskQuestion() {
  const [question, setQuestion] = React.useState(initialQuestion);
  const [answer, setAnswer] = React.useState("");

  const refreshQuestion = () => {
    fetch("/openai-get-question")
      .then((response) => response.json())
      .then((data: { question: { text: string } }) => {
        setQuestion(data.question);
      });
  }

  const handleCopyAnswer = () => {
    setAnswer([
      "Microeconomics is the study of the decisions made by individual people",
      "and includes things like how people choose which groceries to buy or whether to go on vacation.",
      "Macroeconomics studies how governments can affect the broader economy and includes",
      "things like the affects of interest rate decisions made by the central bank."
    ].join(" "));
  }

  return (
    <div>
      <button type="button" className="border rounded p-1" onClick={refreshQuestion}>
        Refresh
      </button>
      <form method="POST" action="/answer-question" className="flex flex-col items-start gap-2">
        <p>Here's your question to learn about <b>Microeconomics vs. Macroeconomics</b>:</p>
        <label htmlFor="question">{question.text}</label>
        <textarea className="rounded border" id="question" name="question" rows={6} cols={60} value={answer} />
        <button type="submit" className="rounded border p-1">Answer</button>
      </form>

      <button type="button" className="border rounded p-1 mt-10" onClick={handleCopyAnswer}>
        Paste Answer
      </button>
    </div>
  )
}