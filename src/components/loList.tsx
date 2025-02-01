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
    console.log("here");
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
      <dl id="learning-objectives">
        {
          los.map((lo) => (
            <Fragment key={lo.name}>
              <dt>{lo.name}</dt>
              <dd>{lo.description}</dd>
            </Fragment>
          ))
        }
      </dl></div >
  )
}