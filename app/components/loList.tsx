import { scoreToGrade } from "../lib/clientUtils";

interface LO {
  rowid: number;
  chapterId: number;
  name: string;
  description: string;
  answerId: number | null;
  score: number | null;
}

interface Props {
  chapterId: number;
  los: LO[];
}
export default function LoList({ chapterId, los }: Props) {
  const refreshLOs = () => {
    fetch(`/openai-lo-list?chapterId=${chapterId}`)
      .then((response) => response.json())
      .then((data: { result: "ok" | "error" }) => {
        if (data.result === "error") {
          console.error("Error refreshing learning objectives");
          return;
        }
        location.reload()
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
              <tr key={lo.rowid} className={index % 2 === 0 ? "bg-blue-100" : ""}>
                <td className="min-w-8 text-center">{index + 1}</td>
                <td>
                  <b>{lo.name}</b>
                  <p>{lo.description}</p>
                </td>
                <td className="text-center">{scoreToGrade(lo.score)}</td>
                <td>
                  <a type="button" className="border rounded p-1" href={lo.answerId ? `/feedback?answerId=${lo.answerId}` : `/ask-question?loId=${lo.rowid}`}>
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