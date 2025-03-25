import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { createServerFn, useServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { scoreToGrade } from "../lib/clientUtils";
import getLOs from "../lib/openai/getLOs";
import { losQueryOptions } from "../lib/queries";

interface LO {
	id: number;
	chapterId: number;
	name: string;
	description: string;
	score: number | null;
	nextSteps: string[];
}

const loadNewLOs = createServerFn({ method: "POST" })
	.validator(z.object({ chapterId: z.number() }))
	.handler(async ({ data: { chapterId } }) => getLOs(chapterId));

interface Props {
	chapterId: number;
	los: LO[];
}
export default function LoList({ chapterId, los }: Props) {
	const refreshLOsFn = useServerFn(loadNewLOs);
	const queryClient = useQueryClient();
	const refreshLOs = useMutation({
		mutationFn: refreshLOsFn,
		onSuccess: () => {
			queryClient.invalidateQueries({
				queryKey: losQueryOptions(chapterId).queryKey,
			});
		},
	});

	return (
		<div>
			<button
				type="button"
				className="border rounded p-1"
				onClick={() => refreshLOs.mutate({ data: { chapterId } })}
			>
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
					{los.map((lo, index) => (
						<tr key={lo.id} className={index % 2 === 0 ? "bg-blue-100" : ""}>
							<td className="min-w-8 text-center">{index + 1}</td>
							<td>
								<b>{lo.name}</b>
								<p>{lo.description}</p>
							</td>
							<td className="text-center">{scoreToGrade(lo.score)}</td>
							<td className="flex gap-2">
								<Link
									className="border rounded p-1"
									to="/ask-question"
									search={{ loId: lo.id }}
								>
									Test
								</Link>
								{lo.nextSteps.length > 0 && (
									<Link
										className="border rounded p-1"
										to="/feedback"
										search={{ loId: lo.id }}
									>
										Review
									</Link>
								)}
							</td>
						</tr>
					))}
				</tbody>
			</table>
		</div>
	);
}
