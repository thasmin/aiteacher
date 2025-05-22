import { Link } from "@tanstack/react-router";
import { scoreToGrade } from "../lib/clientUtils";

interface LO {
	id: number;
	slug: string;
	chapterId: number;
	name: string;
	description: string;
	score: number | null;
}

interface Props {
	titleSlug: string;
	chapterSlug: string;
	los: LO[];
}
export default function LoList({ titleSlug, chapterSlug, los }: Props) {
	return (
		<div>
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
					{los.map((lo, index) => (
						<tr key={lo.id} className={index % 2 === 0 ? "bg-blue-100" : ""}>
							<td className="min-w-8 text-center">{index + 1}</td>
							<td>
								<b>{lo.name}</b>
								<p>{lo.description}</p>
							</td>
							<td className="text-center">{scoreToGrade(lo.score)}</td>
							<td className="gap-2 align-middle">
								<Link
									className="border rounded p-1"
									to="/title/$titleSlug/chapter/$chapterSlug/lesson/$loSlug"
									params={{ titleSlug, chapterSlug, loSlug: lo.slug }}
								>
									Test
								</Link>
							</td>
						</tr>
					))}
				</tbody>
			</table>
		</div>
	);
}
