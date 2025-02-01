import React, { Fragment } from "react";

const initialLOs = [
  {
    name: "Understanding Basic Economic Concepts",
    description:
      "Students will be able to define and explain fundamental economic terms such as scarcity, choice, and opportunity cost.",
  },
  {
    name: "Microeconomics vs. Macroeconomics",
    description:
      "Students will differentiate between microeconomics and macroeconomics and understand their relevance in economic analysis.",
  },
  {
    name: "The Role of Economic Models",
    description:
      "Students will learn how economic models are constructed and used to analyze economic concepts and real-world scenarios.",
  },
  {
    name: "The Importance of Marginal Analysis",
    description:
      "Students will grasp the significance of marginal analysis in decision-making processes within economics.",
  },
  {
    name: "Understanding Economic Systems",
    description:
      "Students will explore different economic systems (market, command, and mixed economies) and their implications for resource allocation.",
  },
  {
    name: "Evaluating Economic Questions",
    description:
      "Students will develop the ability to formulate and evaluate economic questions and theories critically.",
  },
];

export default function LoList() {
  const [los, setLOs] = React.useState(initialLOs);

  const refreshLOs = () => {
    fetch("/openai-lo-list")
      .then((response) => response.json())
      .then((data: { learningObjectives: { name: string; description: string }[] }) => {
        console.log(data);
        setLOs(data.learningObjectives);
      });
  }

  return (
    <div>
      <button type="button" className="border rounded p-1" onClick={refreshLOs}>
        Refresh
      </button>
      <table className="border [&_td]:p-1 [&_th]:p-1">
        <thead>
          <tr className="border-b">
            <th />
            <th>Learning Objective</th>
            <th>Current Grade</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {
            los.map((lo, index) => (
              <tr key={lo.name} className={index % 2 === 0 ? "bg-blue-100" : ""}>
                <td className="min-w-8 text-center">{index + 1}</td>
                <td>
                  <b>{lo.name}</b>
                  <p>{lo.description}</p>
                </td>
                <td className="text-center">{index === 0 ? "A-" : ""}</td>
                <td>
                  <a type="button" className="border rounded p-1" href={"/ask-question"}>
                    Learn
                  </a>
                </td>
              </tr>
            ))
          }
        </tbody>
      </table>
    </div>
  )
}